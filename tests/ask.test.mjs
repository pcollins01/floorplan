// Asking questions on the map: serve.mjs runs the Claude Code, Codex, DeepSeek Harness or Antigravity
// CLI on the person's own sign-in, read-only, and turns its event stream into progress lines and an
// answer board. Stand-in CLIs (fixtures/fake-cli) record what they were given, so these run without any
// of them installed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { REPO, shopApp, run, cleanup } from './helpers.mjs';

const FAKE = path.join(REPO, 'tests', 'fixtures', 'fake-cli');
let root;
const servers = [];

/** Starts the map's server with these environment overrides; returns { base, token, page, log }. */
async function serve(env) {
  const log = path.join(root, `fake-${servers.length}.log`);
  const port = 20000 + Math.floor(Math.random() * 20000);
  const server = spawn(process.execPath, [path.join(root, 'floorplan', 'serve.mjs'), '--port', String(port), '--no-open'], {
    cwd: root, env: { ...process.env, FLOORPLAN_NO_PROMPTS: '1', FLOORPLAN_ENGINE: '', FLOORPLAN_DSH: path.join(root, 'no-such-cli'), FLOORPLAN_ANTIGRAVITY: path.join(root, 'no-such-cli'), FAKE_LOG: log, ...env }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  servers.push(server);
  const base = await new Promise((resolve, reject) => {
    let out = '';
    const timer = setTimeout(() => reject(new Error(`server didn't start: ${out}`)), 20000);
    server.stdout.on('data', (d) => { out += d; const m = /Floorplan: (http:\/\/\S+)/.exec(out); if (m) { clearTimeout(timer); resolve(m[1]); } });
    server.on('exit', (code) => reject(new Error(`server exited (${code}): ${out}`)));
  });
  const html = await (await fetch(base + '/')).text();
  const page = JSON.parse(/window\.FLOORPLAN_SERVER=(\{.*?\});/.exec(html)[1]);
  return { base, token: page.token, page, calls: () => fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) };
}

/** Asks one question and returns its server-sent events as [{ event, data }]. */
async function ask(s, question, session) {
  const r = await fetch(s.base + '/api/ask', { method: 'POST', headers: { 'content-type': 'application/json', 'x-floorplan-token': s.token }, body: JSON.stringify({ question, session }) });
  return (await r.text()).split('\n\n').filter(Boolean).map((b) => ({ event: /^event: (\w+)/.exec(b)[1], data: JSON.parse(/^data: (.*)$/m.exec(b)[1]) }));
}
const pick = (events, name) => events.filter((e) => e.event === name).map((e) => e.data);

// built "by Claude Code" whichever agent runs the tests, so the engine order below is predictable
before(() => { root = shopApp(); run('scan.mjs', root); run('build.mjs', root, '--no-claude-md', '--agent', 'claude'); });
after(async () => {
  // wait for the servers to exit first: on Windows their working folder can't be removed while they run
  await Promise.all(servers.filter((s) => s.exitCode === null).map((s) => new Promise((resolve) => { s.once('exit', resolve); s.kill(); })));
  cleanup(root);
});

test('with only Codex installed, questions run through Codex, read-only and out of its history', async () => {
  const s = await serve({ FLOORPLAN_CLAUDE: path.join(root, 'no-such-cli'), FLOORPLAN_CODEX: path.join(FAKE, 'fake-codex.mjs') });
  assert.equal(s.page.engine, 'codex');
  assert.equal(s.page.cli, true);

  const events = await ask(s, 'How do refunds work?');
  assert.deepEqual(pick(events, 'progress').map((p) => p.text), ['Searching the map for "refund"', 'Reading shop-api/routes/orders.js']);
  const [answer] = pick(events, 'answer');
  assert.equal(answer.title, 'Refunds');
  assert.deepEqual(answer.items.map((i) => i.id), ['f:shop-api/routes/orders.js']);
  assert.match(answer.session, /^[0-9a-f]{16}$/);

  const [call] = s.calls();
  const flag = (name) => call.args[call.args.indexOf(name) + 1];
  assert.equal(call.args[0], 'exec');
  assert.equal(flag('--sandbox'), 'read-only');
  assert.ok(call.args.includes('--ephemeral'), 'nothing is saved to the Codex history');
  // Node runs serve.mjs from its real path, and on macOS the temp folder /var/… is really /private/var/…
  assert.equal(fs.realpathSync(flag('-C')), fs.realpathSync(root));
  assert.match(call.input, /How do refunds work\?/);
  assert.match(call.input, /node floorplan\/query\.mjs/);
});

test('Codex gets an answer schema it accepts: every property required, nothing extra', async () => {
  const s = await serve({ FLOORPLAN_CLAUDE: path.join(root, 'no-such-cli'), FLOORPLAN_CODEX: path.join(FAKE, 'fake-codex.mjs') });
  await ask(s, 'What is this?');
  const { schema } = s.calls()[0];
  const check = (node, where) => {
    if (node.type === 'object') {
      assert.equal(node.additionalProperties, false, where);
      assert.deepEqual([...node.required].sort(), Object.keys(node.properties).sort(), where);
      for (const [k, v] of Object.entries(node.properties)) check(v, `${where}.${k}`);
    }
    if (node.type === 'array') check(node.items, `${where}[]`);
  };
  check(schema, 'answer');
  assert.ok(schema.required.includes('steps') && schema.required.includes('followups'));
});

test('a Codex follow-up carries the conversation so far', async () => {
  const s = await serve({ FLOORPLAN_CLAUDE: path.join(root, 'no-such-cli'), FLOORPLAN_CODEX: path.join(FAKE, 'fake-codex.mjs') });
  const [first] = pick(await ask(s, 'How do refunds work?'), 'answer');
  const [second] = pick(await ask(s, 'Who can ask for one?', first.session), 'answer');
  assert.equal(second.session, first.session);
  const calls = s.calls();
  assert.doesNotMatch(calls[0].input, /Earlier in this conversation/);
  assert.match(calls[1].input, /Earlier in this conversation:\nQ: How do refunds work\?\nA: Refunds go through/);
  // an unknown session starts a fresh conversation
  const [other] = pick(await ask(s, 'Start over', 'not-a-session'), 'answer');
  assert.notEqual(other.session, first.session);
  assert.doesNotMatch(s.calls()[2].input, /Earlier in this conversation/);
});

test('a signed-out Codex says so, so the map can tell the person to sign in', async () => {
  const s = await serve({ FLOORPLAN_CLAUDE: path.join(root, 'no-such-cli'), FLOORPLAN_CODEX: path.join(FAKE, 'fake-codex.mjs') });
  const [failure] = pick(await ask(s, 'SIGNED-OUT question'), 'failure');
  assert.equal(failure.code, 'not_logged_in');
  assert.equal(pick(await ask(s, 'SIGNED-OUT again'), 'answer').length, 0);
});

test('the Claude Code CLI comes first for a map Claude built, with read-only tools, and follow-ups resume', async () => {
  const s = await serve({ FLOORPLAN_CLAUDE: path.join(FAKE, 'fake-claude.mjs'), FLOORPLAN_CODEX: path.join(FAKE, 'fake-codex.mjs') });
  assert.equal(s.page.engine, 'claude');
  const events = await ask(s, 'How do refunds work?');
  assert.deepEqual(pick(events, 'progress').map((p) => p.text), ['Reading the map overview', 'Reading shop-api/routes/orders.js']);
  const [answer] = pick(events, 'answer');
  assert.equal(answer.session, 'test-session');
  await ask(s, 'And then?', answer.session);
  const [first, second] = s.calls();
  assert.ok(first.args.includes('-p'));
  assert.deepEqual(first.args.slice(first.args.indexOf('--allowedTools') + 1), ['Bash(node floorplan/query.mjs:*)', 'Read', 'Grep', 'Glob']);
  assert.ok(first.args.slice(first.args.indexOf('--disallowedTools') + 1).includes('Read(floorplan/index.html)'), 'the generated map page is off limits');
  // none of the person's MCP servers: the empty config arrives as one argument, exactly, on every platform
  assert.ok(first.args.includes('--strict-mcp-config'), 'only the MCP servers given here');
  assert.equal(first.args[first.args.indexOf('--mcp-config') + 1], '{"mcpServers":{}}');
  assert.deepEqual(JSON.parse(first.args[first.args.indexOf('--mcp-config') + 1]), { mcpServers: {} });
  assert.ok(second.args.includes('--strict-mcp-config') && second.args.includes('--mcp-config'), 'follow-ups too');
  assert.equal(first.input, 'How do refunds work?');
  assert.equal(second.args[second.args.indexOf('--resume') + 1], 'test-session');
});

test('a person with many MCP servers still gets answers: Claude Code is started with none of them', async () => {
  const s = await serve({ FAKE_MANY_MCP: '1', FLOORPLAN_CLAUDE: path.join(FAKE, 'fake-claude.mjs'), FLOORPLAN_CODEX: path.join(root, 'no-such-cli') });
  const events = await ask(s, 'How do refunds work?');
  assert.deepEqual(pick(events, 'failure'), []);
  assert.equal(pick(events, 'answer')[0]?.title, 'Refunds');
  // the same for the other kinds of request: a new guided flow
  const flow = await fetch(s.base + '/api/ask', { method: 'POST', headers: { 'content-type': 'application/json', 'x-floorplan-token': s.token }, body: JSON.stringify({ question: 'Show checkout', mode: 'flow' }) });
  assert.doesNotMatch(await flow.text(), /Prompt is too long/);
  for (const call of s.calls()) assert.equal(call.args[call.args.indexOf('--mcp-config') + 1], '{"mcpServers":{}}');
});

test('--engine picks one CLI and never falls back to the other', async () => {
  const s = await serve({ FLOORPLAN_ENGINE: 'codex', FLOORPLAN_CLAUDE: path.join(FAKE, 'fake-claude.mjs'), FLOORPLAN_CODEX: path.join(root, 'no-such-cli') });
  assert.equal(s.page.cli, false);
  assert.equal(s.page.want, 'codex');
  const [failure] = pick(await ask(s, 'Anything?'), 'failure');
  assert.equal(failure.code, 'cli_missing');
  assert.match(failure.message, /Codex not found/);
});

test('with only DeepSeek Harness installed, questions run through its headless profile, read-only with saved credentials', async () => {
  const dshHome = path.join(root, 'fake-dsh-home');
  fs.mkdirSync(dshHome, { recursive: true });
  // the marker the server checks for a signed-in DeepSeek account (no real credential is involved)
  fs.writeFileSync(path.join(dshHome, '.credentials.yaml'), 'records:\n  deepseek-account-platform/default:\n    kind: test\n');
  const s = await serve({
    FLOORPLAN_CLAUDE: path.join(root, 'no-such-cli'), FLOORPLAN_CODEX: path.join(root, 'no-such-cli'),
    FLOORPLAN_ANTIGRAVITY: path.join(root, 'no-such-cli'), FLOORPLAN_DSH: path.join(FAKE, 'fake-dsh.mjs'),
    DSH_HOME: dshHome, DSH_SESSION_ID: 'parent-dsh-session', ANTIGRAVITY_AGENT: '1',
  });
  assert.equal(s.page.engine, 'dsh');
  assert.equal(s.page.cli, true);
  assert.equal(s.page.change, false, 'the headless stream has no schema flag');

  const events = await ask(s, 'How do refunds work?');
  assert.deepEqual(pick(events, 'progress').map((p) => p.text), ['Searching the map for "refund"', 'Reading shop-api/routes/orders.js']);
  const [answer] = pick(events, 'answer');
  assert.equal(answer.title, 'Refunds');
  assert.deepEqual(answer.items.map((i) => i.id), ['f:shop-api/routes/orders.js']);
  assert.equal(answer.session, 'test-dsh-session');

  const [first] = s.calls();
  const flag = (name) => first.args[first.args.indexOf(name) + 1];
  assert.equal(flag('--profile'), 'headless');
  assert.ok(first.args.includes('--json'));
  assert.ok(first.args.includes('--patch'));
  assert.equal(first.dshPermissionMode, 'read-only');
  assert.equal(first.dshSessionId, '', 'the DSH session marker is removed before starting the child');
  assert.match(first.input, /How do refunds work\?/);
  assert.match(first.input, /Reply with one JSON object/);
  assert.match(first.patch, /- id: credentials\n  disabled: false/);
  assert.match(first.patch, /provider: "deepseek-account"/);
  assert.match(first.patch, /model: "deepseek-flash"/);

  const [second] = pick(await ask(s, 'Who can ask for one?', answer.session), 'answer');
  assert.equal(second.session, answer.session);
  const calls = s.calls();
  assert.equal(calls[1].args[calls[1].args.indexOf('--session-id') + 1], answer.session, 'a follow-up resumes the headless session');

  const [failure] = pick(await ask(s, 'SIGNED-OUT question'), 'failure');
  assert.equal(failure.code, 'not_logged_in');
  assert.equal(pick(await ask(s, 'SIGNED-OUT again'), 'answer').length, 0);
});

test('with only Antigravity installed, questions run through agy headless, schema-checked and read-only', async () => {
  const s = await serve({
    FLOORPLAN_CLAUDE: path.join(root, 'no-such-cli'), FLOORPLAN_CODEX: path.join(root, 'no-such-cli'),
    FLOORPLAN_DSH: path.join(root, 'no-such-cli'), FLOORPLAN_ANTIGRAVITY: path.join(FAKE, 'fake-agy.mjs'),
    ANTIGRAVITY_AGENT: '1',
  });
  assert.equal(s.page.engine, 'antigravity');
  assert.equal(s.page.cli, true);
  assert.equal(s.page.change, true, 'Antigravity can be held to the answer schema');

  const events = await ask(s, 'How do refunds work?');
  assert.deepEqual(pick(events, 'progress').map((p) => p.text), ['Searching the map for "refund"', 'Reading shop-api/routes/orders.js']);
  const [answer] = pick(events, 'answer');
  assert.equal(answer.title, 'Refunds');
  assert.deepEqual(answer.items.map((i) => i.id), ['f:shop-api/routes/orders.js']);
  assert.equal(answer.session, 'test-agy-session');

  const [first] = s.calls();
  const flag = (name) => first.args[first.args.indexOf(name) + 1];
  assert.equal(flag('--input-format'), 'stream-json');
  assert.equal(flag('--output-format'), 'stream-json');
  assert.equal(flag('--mode'), 'plan');
  assert.equal(first.antigravityAgent, '', 'the Antigravity session marker is removed before starting the child');
  assert.ok(first.settings.permissions.deny.includes('write_file(*)'));
  assert.ok(first.settings.permissions.allow.some((x) => x.startsWith('command(regex:') && x.includes('query\\.mjs')));
  assert.equal(first.schema.type, 'object');
  assert.ok(first.schema.properties.title);
  const sent = JSON.parse(first.input);
  assert.equal(sent.event, 'user');
  assert.match(first.prompt, /How do refunds work\?/);
  assert.equal(JSON.parse(flag('--json-schema')).type, 'object');

  const [second] = pick(await ask(s, 'Who can ask for one?', answer.session), 'answer');
  assert.equal(second.session, answer.session);
  const calls = s.calls();
  assert.equal(calls[1].args[calls[1].args.indexOf('--conversation') + 1], answer.session, 'a follow-up resumes the Antigravity conversation');

  const [failure] = pick(await ask(s, 'SIGNED-OUT question'), 'failure');
  assert.equal(failure.code, 'not_logged_in');
  assert.equal(pick(await ask(s, 'SIGNED-OUT again'), 'answer').length, 0);
});

test('the Antigravity permission overlay anchors query.mjs to read-only subcommands and denies shell metacharacters', async () => {
  const s = await serve({
    FLOORPLAN_CLAUDE: path.join(root, 'no-such-cli'), FLOORPLAN_CODEX: path.join(root, 'no-such-cli'),
    FLOORPLAN_DSH: path.join(root, 'no-such-cli'), FLOORPLAN_ANTIGRAVITY: path.join(FAKE, 'fake-agy.mjs'),
    ANTIGRAVITY_AGENT: '1',
  });
  await ask(s, 'How do refunds work?');
  const [{ settings }] = s.calls();
  const { permissions } = settings;
  for (const tool of ['write_file(*)', 'mcp(*)', 'execute_url(*)', 'read_url(*)']) {
    assert.ok(permissions.deny.includes(tool), `deny must include ${tool}`);
  }
  const regexOf = (list) => {
    const entry = list.find((x) => x.startsWith('command(regex:'));
    assert.ok(entry, 'a command(regex:...) rule must be present');
    return new RegExp(entry.slice('command(regex:'.length, -1));
  };
  const allow = regexOf(permissions.allow);
  const deny = regexOf(permissions.deny);

  for (const command of [
    'node floorplan/query.mjs overview',
    'node floorplan/query.mjs find "refund" --kind endpoint --limit 15',
    'node floorplan/query.mjs show f:shop-api/routes/orders.js',
    'node floorplan/query.mjs show "POST /orders/:id/refund"',
    'node floorplan/query.mjs path n:web s:shop-api/routes/orders.js#0',
  ]) {
    assert.ok(allow.test(command), `allow must accept: ${command}`);
    assert.ok(!deny.test(command), `deny must not flag: ${command}`);
  }
  for (const command of [
    'cat /etc/passwd; node floorplan/query.mjs overview',
    'node floorplan/query.mjs overview ; whoami',
    'node floorplan/query.mjs find "x" && id',
    'node floorplan/query.mjs overview || id',
    'node floorplan/query.mjs overview | sh',
    'node floorplan/query.mjs find "$(whoami)"',
    'node floorplan/query.mjs find "`id`"',
    'node floorplan/query.mjs overview > /tmp/pwn',
    'node floorplan/query.mjs overview\nwhoami',
  ]) {
    assert.ok(!allow.test(command), `allow must reject: ${command}`);
    assert.ok(deny.test(command), `deny must match: ${command}`);
  }
});

// Windows: a newer npm install of Claude Code has the real program at <npm>/node_modules/@anthropic-ai/claude-code/bin/claude.exe, no cli.js, and only
// shell shims beside it (the extensionless "claude" that `where claude` lists first, and claude.cmd), which can't be spawned. The server must use the real program.
test('on Windows, a Claude Code npm install with only bin/claude.exe is found and run (not the shell shim)', { skip: process.platform !== 'win32' }, async () => {
  const npm = path.join(root, 'fake-npm');
  const pkg = path.join(npm, 'node_modules', '@anthropic-ai', 'claude-code', 'bin');
  fs.mkdirSync(pkg, { recursive: true });
  fs.writeFileSync(path.join(npm, 'claude'), '#!/bin/sh\n'); // the shim: a text file that can't be run
  const fakeExe = path.join(pkg, 'claude.exe');
  fs.copyFileSync(process.execPath, fakeExe); // a program that answers --version (a copy, not a link: a link can't be removed afterwards on some Windows runners)
  fs.chmodSync(fakeExe, 0o666); // the copy keeps Node's read-only flag, which stops the folder being cleaned up
  const s = await serve({ FLOORPLAN_CLAUDE: path.join(npm, 'claude'), FLOORPLAN_CODEX: path.join(root, 'no-such-cli') });
  assert.equal(s.page.engine, 'claude');
  assert.equal(s.page.version, process.version);
});

// Strict fixture validation: a flag typo or malformed payload must fail the stand-in CLI, not be ignored.
const runFake = (file, args, stdin = '') => new Promise((resolve) => {
  const child = spawn(process.execPath, [path.join(FAKE, file), ...args], { stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '', err = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { err += d; });
  child.on('close', (code) => resolve({ code, stdout: out, stderr: err }));
  child.stdin.end(stdin);
});

test('the stand-in agy rejects unknown flags and malformed settings', async () => {
  const cases = [
    { args: ['--bogus'], match: /unknown flag/ },
    { args: ['--input-format', 'stream-json', '--output-format', 'stream-json', '--settings', 'not-json'], match: /--settings is not valid JSON/ },
    { args: ['--input-format', 'stream-json', '--output-format', 'stream-json', '--settings', '{"permissions":{"allow":"x"}}'], match: /permissions\.allow must be an array/ },
    { args: ['--input-format', 'stream-json', '--output-format', 'stream-json', '--mode', 'sideways'], match: /--mode/ },
    { args: ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json'], match: /-p\/--print/ },
  ];
  for (const c of cases) {
    const r = await runFake('fake-agy.mjs', c.args, '{"event":"user","message":{"content":"hi"}}');
    assert.notEqual(r.code, 0, `${c.args.join(' ')} must fail`);
    assert.match(r.stderr, c.match);
  }
});

test('the stand-in dsh rejects unknown flags, a non-headless profile and an empty patch or prompt', async () => {
  const patch = path.join(root, 'non-empty-patch.yaml');
  fs.writeFileSync(patch, 'model: deepseek-flash');
  const cases = [
    { args: ['--bogus'], stdin: 'hi', match: /unknown flag/ },
    { args: ['--profile', 'ask', '--json'], stdin: 'hi', match: /--profile must be headless/ },
    { args: ['--profile', 'headless', '--patch', path.join(root, 'no-such-patch.yaml'), '--json'], stdin: 'hi', match: /--patch/ },
    { args: ['--profile', 'headless', '--patch', patch, '--json'], stdin: '', match: /empty/ },
  ];
  for (const c of cases) {
    const r = await runFake('fake-dsh.mjs', c.args, c.stdin);
    assert.notEqual(r.code, 0, `${c.args.join(' ')} must fail`);
    assert.match(r.stderr, c.match);
  }
});

test('a CLI that fails with a generic error is reported as cli_error, not a login problem', async () => {
  const broken = path.join(root, 'broken-agy.mjs');
  fs.writeFileSync(broken, 'process.stdin.on("data", () => {}); process.stdin.on("end", () => { console.error("agy: unknown flag: --bogus"); process.exit(1); });');
  const s = await serve({
    FLOORPLAN_CLAUDE: path.join(root, 'no-such-cli'), FLOORPLAN_CODEX: path.join(root, 'no-such-cli'),
    FLOORPLAN_DSH: path.join(root, 'no-such-cli'), FLOORPLAN_ANTIGRAVITY: broken,
    ANTIGRAVITY_AGENT: '1',
  });
  const [failure] = pick(await ask(s, 'Anything?'), 'failure');
  assert.equal(failure.code, 'cli_error');
  assert.match(failure.message, /unknown flag/);
});

const runCommand = (command, args) => new Promise((resolve) => {
  const [cmd, cmdArgs] = process.platform === 'win32' ? ['cmd', ['/c', command, ...args]] : [command, args];
  const child = spawn(cmd, cmdArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { err += d; });
  child.on('error', (e) => resolve({ code: null, stdout: out, stderr: String(e.message) }));
  child.on('close', (code) => resolve({ code, stdout: out, stderr: err }));
});

test('the real agy and dsh binaries still accept every flag serve.mjs passes', { skip: process.env.FLOORPLAN_TEST_REAL_CLI !== '1' }, async () => {
  const literal = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const agy = await runCommand('agy', ['--help']);
  assert.equal(agy.code, 0, `agy --help failed: ${agy.stderr}`);
  for (const flag of ['--input-format', '--output-format', '--json-schema', '--mode', '--settings', '--conversation', '--model']) {
    assert.match(agy.stdout + agy.stderr, new RegExp(literal(flag)), `agy --help must still list ${flag}`);
  }
  const dsh = await runCommand('dsh', ['--help']);
  const headless = await runCommand('dsh', ['--profile', 'headless', '--help']);
  assert.equal(dsh.code, 0, `dsh --help failed: ${dsh.stderr}`);
  assert.equal(headless.code, 0, `dsh --profile headless --help failed: ${headless.stderr}`);
  for (const flag of ['--profile', '--patch', '--json', '--session-id']) {
    assert.match(dsh.stdout + dsh.stderr + headless.stdout + headless.stderr, new RegExp(literal(flag)), `dsh --help must still list ${flag}`);
  }
});
