# Floorplan in DeepSeek Harness

Floorplan works in [DeepSeek Harness](https://deepseek-harness.github.io/deepseek-harness/) the same way it works in Claude Code and Codex: the same skill, scripts and map. The map's Ask bar runs through your own DeepSeek Harness sign-in.

## What you need

- **DeepSeek Harness** installed and signed in. The `dsh` CLI is needed for the map's Ask bar; its `headless` profile is created automatically the first time the Ask bar starts.
- **[Node.js](https://nodejs.org) 18 or newer.**

## Install

DeepSeek Harness discovers Agent Skills in these folders:

| Scope | Folder |
|---|---|
| A project | `<workspace>/.dsh/skills/floorplan` or `<workspace>/.agents/skills/floorplan` |
| Every project | `~/.dsh/skills/floorplan` or `~/.agents/skills/floorplan` |

Clone this repository and link or copy its `skills/floorplan` folder into one of them. For example, on macOS or Linux:

```bash
git clone https://github.com/haydenschmitty/floorplan
mkdir -p ~/.agents/skills
ln -s "$PWD/floorplan/skills/floorplan" ~/.agents/skills/floorplan
```

On Windows, copy `skills\floorplan` to `%USERPROFILE%\.agents\skills\floorplan` (or make a directory symbolic link with `New-Item -ItemType SymbolicLink`). `~/.agents/skills` is shared with Antigravity, so one copy works in both.

Start a new session and ask for a floorplan, or type `/floorplan`.

## Make your first map

Open your project and ask in plain words:

> Draw a floorplan of this codebase

Everything after that is the same as in Claude Code ([Getting started](getting-started.md#make-your-first-map)): Floorplan scans the code, describes every part, file and web request, builds the map and opens it. Later, "update the floorplan" re-reads only what changed.

## Asking questions on the map

The map's Ask bar runs `dsh --profile headless` with the question on stdin and reads its JSON event stream. It runs the question under DeepSeek Harness's **read-only** file policy, in your project folder.

The server enables the headless profile's saved credential store through a small `--patch` overlay it writes to `floorplan/.cache/dsh-headless.yaml`. If you are signed in to a DeepSeek account, it also selects the `deepseek-account` route, so no API key is needed; otherwise the headless profile's configured API key is used. If your `headless` profile already sets `agent-default-model`, the server respects it. `--model <name>` (or `FLOORPLAN_DSH_MODEL`) picks another model, and `FLOORPLAN_DSH_PROVIDER` picks another provider route. Each new question starts a saved DeepSeek Harness session; follow-up questions reuse it.

The server uses whichever agent built the map and falls back to the others if that one is not installed. To choose:

```bash
node floorplan/serve.mjs --engine dsh
```

It finds `dsh` on your PATH or its npm install. If yours is somewhere else, pass `--dsh /path/to/dsh`.

## Trying a working copy

Point DeepSeek Harness at this checkout by adding its skill folder to a project's `.dsh/skills` or `.agents/skills` folder, or to `~/.dsh/skills` / `~/.agents/skills`. A link to `skills/floorplan` within the checkout is enough. Start a new session after changing the skill.

## Update or remove it

Replace the linked or copied `floorplan` skill folder with the new version (or pull the repository if you linked it). To remove it, delete `~/.dsh/skills/floorplan` or `~/.agents/skills/floorplan` (or the project's copy). Your maps stay in each project's `floorplan/` folder until you delete them.
