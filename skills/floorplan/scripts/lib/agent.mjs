// Which coding agent is running the skill: Claude Code, Codex, DeepSeek Harness or Antigravity. The map
// records it, so its Ask bar and "Fix with …" prompts name the right one, and serve.mjs answers through
// the same CLI. --agent <name> (or FLOORPLAN_AGENT) decides; otherwise each agent is recognised by the
// variables it sets for every command it runs, and anything else is taken to be Claude Code. Adding an
// agent is an entry here. "none" is for maps made without an agent session (in CI, in scripts, from your
// own tooling): the map then names no agent in its prompts. Unattended mode (FLOORPLAN_UNATTENDED=1)
// implies it unless one is named.
import { isUnattended } from './common.mjs';

const DETECT = {
  claude: () => false, // the default
  codex: (env) => !!(env.CODEX_THREAD_ID || env.CODEX_SESSION_ID),
  // DeepSeek Harness sets DSH_SESSION_ID for every command run by its tools. Its per-session marker is
  // stronger than Antigravity's, so a Harness started inside an Antigravity terminal is still DSH's map.
  dsh: (env) => !!env.DSH_SESSION_ID,
  antigravity: (env) => !!env.ANTIGRAVITY_AGENT,
  none: () => false, // only when asked for, or in unattended mode
};
export const AGENTS = Object.keys(DETECT);

export function detectAgent(args = {}, env = process.env) {
  const v = String(args.agent || env.FLOORPLAN_AGENT || '').toLowerCase();
  if (AGENTS.includes(v)) return v;
  if (isUnattended(env)) return 'none';
  return AGENTS.find((a) => DETECT[a](env)) || 'claude';
}

const CLI_NAMES = {
  claude: 'the Claude Code CLI',
  codex: 'Codex',
  dsh: 'the DeepSeek Harness CLI',
  antigravity: 'the Antigravity CLI',
};
const CLI_COMMANDS = { claude: 'claude', codex: 'codex', dsh: 'dsh', antigravity: 'agy' };
const CLI_WORDS = { claude: /claude/i, codex: /codex/i, dsh: /dsh|deepseek/i, antigravity: /antigravity|agy/i };
/**
 * What the CLI answering the map's questions is called, for open.mjs: its usual name, or, when its --version
 * names another program (a wrapper installed under the same command, `devin 3000.11.238` answering to
 * `claude`), that program, so the label never claims a different agent for something else.
 */
export function cliLabel(engine, version = '') {
  const usual = CLI_NAMES[engine] || CLI_NAMES.claude;
  const command = CLI_COMMANDS[engine] || CLI_COMMANDS.claude;
  const v = String(version || '').trim();
  const named = /^([A-Za-z][\w.-]{0,40})\s+v?\d/.exec(v)?.[1];
  if (!named || (CLI_WORDS[engine] || CLI_WORDS.claude).test(v)) return usual;
  return `${named}, found as the ${command} command`;
}
