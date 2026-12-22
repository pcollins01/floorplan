// Stands in for `dsh` in tests: answers --version, and for a headless run logs its arguments, prompt,
// generated credential patch and environment to $FAKE_LOG, then prints the JSONL events a real run would.
// A prompt containing "SIGNED-OUT" ends the turn with a missing-credential error, as a headless profile
// without a usable credential does. It also enforces the exact flag contract serve.mjs relies on, so a
// flag typo, wrong profile or empty patch/prompt fails the tests instead of being silently ignored.
import fs from 'node:fs';

const args = process.argv.slice(2);
const die = (msg) => { console.error(`dsh: ${msg}`); process.exit(1); };
const KNOWN_FLAGS = new Set(['--version', '-V', '--profile', '--patch', '--json', '--session-id']);

if (args[0] === '--version' || args[0] === '-V') { console.log('0.2.1-test'); process.exit(0); }

// Strict flag parsing: only the launcher + headless flags a real `dsh` accepts, exactly one value each
// (--json is a boolean), and the headless profile / patch file serve.mjs relies on must hold.
const flags = new Map();
for (let i = 0; i < args.length; i++) {
  const flag = args[i];
  if (!flag.startsWith('-')) die(`unexpected positional argument: ${flag}`);
  if (!KNOWN_FLAGS.has(flag)) die(`unknown flag: ${flag}`);
  if (flag === '--json') { flags.set(flag, true); continue; }
  const value = args[i + 1];
  if (value === undefined || value.startsWith('-')) die(`missing value for ${flag}`);
  flags.set(flag, value);
  i++;
}
if (flags.get('--profile') !== 'headless') die('--profile must be headless');
const patchArg = flags.get('--patch') || '';
if (!patchArg || !fs.existsSync(patchArg) || fs.readFileSync(patchArg, 'utf8').trim() === '') {
  die('--patch must name a non-empty file');
}

let input = '';
process.stdin.on('data', (d) => { input += d; });
process.stdin.on('end', () => {
  if (input.trim() === '') die('stdin prompt must not be empty');
  const patch = fs.readFileSync(patchArg, 'utf8');
  fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({
    args, input, patch,
    dshPermissionMode: process.env.DSH_PERMISSION_MODE || '',
    dshSessionId: process.env.DSH_SESSION_ID || '',
  }) + '\n');
  const out = (ev) => console.log(JSON.stringify(ev));
  const sessionId = flags.get('--session-id') || 'test-dsh-session';
  out({ type: 'session', sessionId, cwd: process.cwd() });
  if (input.includes('SIGNED-OUT')) {
    const message = 'MISSING_CREDENTIAL: llm-deepseek: no API key for provider route "deepseek-official"';
    out({ type: 'status', phase: 'turn_end', turn: 1, reason: { kind: 'error', error: { code: 'MISSING_CREDENTIAL', message } } });
    out({ type: 'final', text: '' });
    console.error(`dsh: ${message}`);
    process.exitCode = 1;
    return;
  }
  out({ type: 'status', phase: 'turn_start', turn: 1 });
  out({ type: 'tool_call', callId: 'call-1', tool: 'pwsh', input: { command: 'node floorplan/query.mjs find "refund"' } });
  out({ type: 'tool_call', callId: 'call-2', tool: 'read', input: { file_path: 'shop-api/routes/orders.js' } });
  out({ type: 'final', text: JSON.stringify({
    title: 'Refunds', answer: 'Refunds go through [[f:shop-api/routes/orders.js]].',
    items: [{ id: 'f:shop-api/routes/orders.js', note: 'Holds the refund endpoint.' }], steps: [], followups: ['Who can ask for one?'],
  }) });
});
