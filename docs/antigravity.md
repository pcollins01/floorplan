# Floorplan in Antigravity

Floorplan works in [Google Antigravity](https://antigravity.google/) (the App, the IDE and the CLI) as an Agent Skill and a plugin. It uses the same skill, scripts and map as the Claude Code and Codex versions.

## What you need

- **Antigravity** installed. The App, IDE or CLI all load the same skill.
- For the map's Ask bar, the **`agy` CLI**, signed in once with an interactive `agy` session (or `agy login`). The App and IDE are separate from the CLI; the Ask bar uses the CLI's cached sign-in.
- **[Node.js](https://nodejs.org) 18 or newer.**

## Install

**As a plugin**, from a terminal:

```bash
agy plugin install https://github.com/haydenschmitty/floorplan
```

Or, from a local checkout:

```bash
agy plugin install /path/to/floorplan
```

The plugin manifest is `.antigravity-plugin/plugin.json`; the skill lives in `skills/floorplan`. `agy plugin validate ./floorplan` checks the plugin before you install it. After installing, Floorplan's skill is available in new sessions, including through Antigravity's Customizations panel.

**As a skill folder**, copy or link `skills/floorplan` into one of Antigravity's skill roots:

| Scope | Folder |
|---|---|
| A project | `<workspace>/.agents/skills/floorplan` |
| Every project | `~/.gemini/config/skills/floorplan` or `~/.agents/skills/floorplan` |
| Antigravity CLI only | `~/.gemini/antigravity-cli/skills/floorplan` or `~/.gemini/skills/floorplan` |

`~/.agents/skills` is shared with DeepSeek Harness, so one copy works in both. Start a new session and ask for a floorplan, or type `/floorplan`.

## Make your first map

Open your project and ask in plain words:

> Draw a floorplan of this codebase

Everything after that is the same as in Claude Code ([Getting started](getting-started.md#make-your-first-map)): Floorplan scans the code, describes every part, file and web request, builds the map and opens it. Later, "update the floorplan" re-reads only what changed.

## Asking questions on the map

The map's Ask bar runs `agy` in print mode, with NDJSON on stdin and stdout and the map's answer JSON schema enforced by `--json-schema`. It runs in Antigravity's **plan** mode with a session-only `--settings` overlay: `write_file(*)` is denied, and only `node floorplan/query.mjs ...` is allowed to run in the shell. It uses the cached `agy` sign-in. Because Antigravity supports structured output, the **Change** switch also works on a blueprint.

The server uses whichever agent built the map and falls back to the others if that one is not installed. To choose:

```bash
node floorplan/serve.mjs --engine antigravity
```

It finds `agy` on your PATH, in `~/.local/bin`, or on Windows under `%LOCALAPPDATA%\agy\bin`. If yours is somewhere else, pass `--antigravity /path/to/agy`. `--model <name>` picks the model.

## Update or remove it

Reinstall the plugin from the updated source, or replace the linked or copied skill folder. To remove it, run `agy plugin uninstall floorplan` (or delete the skill folder). Your maps stay in each project's `floorplan/` folder until you delete them.
