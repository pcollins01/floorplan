// Stands in for `agy` in tests: answers --version, reads an NDJSON user event on stdin, logs its
// arguments, prompt, settings and environment to $FAKE_LOG, then prints the NDJSON events a real
// headless run would. A prompt containing "SIGNED-OUT" ends with an authentication error. It also
// enforces the exact flag contract serve.mjs relies on, so a flag typo or malformed payload fails
// the tests instead of being silently ignored.
import fs from 'node:fs';

const args = process.argv.slice(2);
const die = (msg) => { console.error(`agy: ${msg}`); process.exit(1); };
const KNOWN_FLAGS = new Set(['--version', '--input-format', '--output-format', '--json-schema', '--mode', '--settings', '--conversation', '--model', '-p', '--print']);

if (args[0] === '--version') { console.log('agy 1.5.30-test'); process.exit(0); }

// Strict flag parsing: every flag must be one `agy` really accepts, each takes exactly one value
// (except -p/--print), and the stream-json / plan-mode combinations serve.mjs uses must hold.
const flags = new Map();
for (let i = 0; i < args.length; i++) {
  const flag = args[i];
  if (!flag.startsWith('-')) die(`unexpected positional argument: ${flag}`);
  if (!KNOWN_FLAGS.has(flag)) die(`unknown flag: ${flag}`);
  if (flag === '-p' || flag === '--print') { flags.set(flag, true); continue; }
  const value = args[i + 1];
  if (value === undefined || value.startsWith('-')) die(`missing value for ${flag}`);
  flags.set(flag, value);
  i++;
}
if ((flags.has('-p') || flags.has('--print')) && flags.get('--input-format') === 'stream-json') {
  die('-p/--print cannot be combined with --input-format stream-json');
}
if (flags.get('--input-format') === 'stream-json' && flags.get('--output-format') !== 'stream-json') {
  die('--input-format stream-json requires --output-format stream-json');
}
if (flags.has('--mode') && !['accept-edits', 'auto', 'plan'].includes(flags.get('--mode'))) {
  die(`--mode must be one of accept-edits|auto|plan, got ${flags.get('--mode')}`);
}
const schemaArg = flags.get('--json-schema') || '{}';
const settingsArg = flags.get('--settings') || '{}';
let schema = null, settings = null;
try { schema = JSON.parse(schemaArg); } catch { die('--json-schema is not valid JSON'); }
try { settings = JSON.parse(settingsArg); } catch { die('--settings is not valid JSON'); }
if (settings?.permissions) {
  for (const key of ['allow', 'deny']) {
    if (settings.permissions[key] !== undefined && !Array.isArray(settings.permissions[key])) {
      die(`--settings permissions.${key} must be an array`);
    }
  }
}

let input = '';
process.stdin.on('data', (d) => { input += d; });
process.stdin.on('end', () => {
  let event;
  try { event = JSON.parse(input.trim()); } catch { die('stdin is not valid NDJSON'); }
  if (!event || event.event !== 'user' || !event.message || typeof event.message.content !== 'string') {
    die('stdin must be a {event:"user",message:{content}} object');
  }
  const prompt = event.message.content;
  fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({
    args, input, prompt, schema, settings,
    antigravityAgent: process.env.ANTIGRAVITY_AGENT || '',
  }) + '\n');
  const out = (ev) => console.log(JSON.stringify(ev));
  const sessionId = flags.get('--conversation') || 'test-agy-session';
  out({ event: 'init', conversation_id: sessionId, init: { cwd: process.cwd(), permission_mode: 'request-review' } });
  if (prompt.includes('SIGNED-OUT')) {
    out({ event: 'result', result: { conversation_id: sessionId, status: 'ERROR', response: '', error: 'Authentication required', duration_seconds: 0, num_turns: 0 } });
    process.exitCode = 1;
    return;
  }
  out({ event: 'step_update', step_update: { conversation_id: sessionId, step_index: 1, state: 'DONE', step_type: 'tool', tool_name: 'run_command', tool_info: { name: 'run_command', parameters: { CommandLine: 'node floorplan/query.mjs find "refund"' }, output: '' } } });
  out({ event: 'step_update', step_update: { conversation_id: sessionId, step_index: 2, state: 'DONE', step_type: 'tool', tool_name: 'view_file', tool_info: { name: 'view_file', parameters: { AbsolutePath: 'shop-api/routes/orders.js' }, output: '' } } });
  const answer = {
    title: 'Refunds', answer: 'Refunds go through [[f:shop-api/routes/orders.js]].',
    items: [{ id: 'f:shop-api/routes/orders.js', note: 'Holds the refund endpoint.' }], steps: [], followups: ['Who can ask for one?'],
  };
  out({ event: 'result', result: { conversation_id: sessionId, status: 'SUCCESS', response: JSON.stringify(answer), structured_output: answer, json_schema: schema, duration_seconds: 0.1, num_turns: 1 } });
});
