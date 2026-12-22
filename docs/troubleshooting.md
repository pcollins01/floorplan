# Troubleshooting

### The Ask bar says it needs the Claude Code CLI
The map is open without a way to ask questions. Either:
- install the [Claude Code CLI](https://code.claude.com/docs/en/overview), sign in, then ask Claude to update the floorplan or run `node floorplan/serve.mjs`;
- or open the map in the Claude app: ask Claude to "publish my floorplan to the Claude app". Answers there come from the map only.

### The CLI is installed but isn't found
`serve.mjs` looks for `claude` on your PATH and in `~/.local/bin`. If it lives somewhere else:

```bash
node floorplan/serve.mjs --claude /path/to/claude
```

### Codex: the Ask bar says it needs Codex
The map's server looks for `codex` on your PATH and, on Windows, for the CLI that comes with the Codex desktop app. Install the [Codex CLI](https://developers.openai.com/codex/cli), or point the server at yours:

```bash
node floorplan/serve.mjs --codex /path/to/codex
```

If it says Codex isn't signed in, open the Codex app (or run `codex login`) and sign in with ChatGPT. More in [Floorplan in Codex](codex.md).

### DeepSeek Harness: the Ask bar says it needs DeepSeek Harness
The map's server looks for `dsh` on your PATH and its npm install. Install DeepSeek Harness (the CLI is needed), or point the server at yours:

```bash
node floorplan/serve.mjs --dsh /path/to/dsh
```

If it reports a missing credential, sign in to DeepSeek Harness or give its headless profile a DeepSeek API key. The map server enables the headless profile's saved credentials and, when you are signed in, selects the DeepSeek account route. More in [Floorplan in DeepSeek Harness](dsh.md).

### Antigravity: the Ask bar says it needs Antigravity
The map's server looks for `agy` on your PATH, in `~/.local/bin`, and on Windows under `%LOCALAPPDATA%\agy\bin`. Install the Antigravity CLI, or point the server at yours:

```bash
node floorplan/serve.mjs --antigravity /path/to/agy
```

If it says Antigravity isn't signed in, run `agy` interactively once to sign in. More in [Floorplan in Antigravity](antigravity.md).

### Codex: the map didn't open, or Ask stopped working after Codex opened it
Codex runs commands in a sandbox, and the map's server needs to keep running and reach the network. Allow the server to run outside the sandbox when Codex asks, or run `node floorplan/serve.mjs` yourself from the project folder.

### A question fails with "Prompt is too long"
With Claude Code, update the map (`claude plugin update floorplan@floorplan`, then rebuild): questions now run without your MCP servers, whose tool descriptions were filling the context. With Codex, the MCP servers you set up for Codex still load, so turn off the ones you don't need (`enabled = false` under that server in `~/.codex/config.toml`).

### `node` isn't recognized
Install [Node.js](https://nodejs.org) 18 or newer, then start a new session so your agent picks it up.

### My agent keeps asking to run `node` scripts
In Claude Code, Floorplan pre-approves its own scripts while it's running, but it may still ask in some setups. Choose the option to always allow them for this project. Codex, DeepSeek Harness and Antigravity ask according to their permission settings; allowing Floorplan's `node` scripts for the project stops the prompts.

### The skill doesn't show up
Plugins and skills load when a session starts, so start a new one after installing. Check that it's installed and enabled:

```bash
claude plugin list
```

Plain requests like "make me a floorplan" work without the slash command. If you do want it, it's `/floorplan:floorplan`.

In Codex, check **Plugins** in the app, or run `codex plugin list`, and start a new chat after installing. To call it by name, type `$floorplan`. In DeepSeek Harness, check that the skill folder is under `.dsh/skills` or `.agents/skills`; in Antigravity, check `agy plugin list` or **Customizations → Installed**. Start a new session and type `/floorplan`.

### The map looks out of date
Ask your agent to "update the floorplan". If a tab was already open, it reloads itself once the update finishes.

### The map is blank, or stuck on "Laying out"
Maps made before version 0.1.3 load their layout engine from the internet, so check your connection or any content blocker, or ask your agent to "update the floorplan". Newer maps have everything built in and work offline.

### The Ask bar has no Change switch
**Change** appears only on a [blueprint](getting-started.md#plan-something-you-havent-built-yet), opened through its server (`node floorplan/serve.mjs`) with an agent that can hold answers to the map's schema: Claude Code, Codex or Antigravity. DeepSeek Harness's headless mode has no schema flag, so it answers questions but offers no Change switch. A map of real code doesn't have Change: ask your agent to change the code, then update the floorplan.

### A change to a blueprint failed, or I don't like it
If the updated plan doesn't pass Floorplan's checks after a second try, nothing is saved and the map stays as it was; try asking more specifically. If a change went through but isn't what you wanted, press **Undo** in its summary, or ask for another change. The previous versions are kept in `floorplan/.cache/history/`.

### A connection is missing
Floorplan finds most web requests and imports by reading the code, but not all of them, for example requests to an address that only exists in settings. Ask your agent to add the missing connection to the floorplan; it records it in `architecture.json` and it stays on every update.

### A file is in the wrong part, or under "Unassigned"
Ask your agent to move it, or edit the `paths` patterns in `floorplan/architecture.json` and ask for an update.

### A repo is missing from the map, or the scan lists PROBLEMS
The scan lists each repo git couldn't list files for, with the likely fix. The usual causes:
- **git isn't installed**, or isn't on the PATH of whatever runs Floorplan;
- **"dubious ownership"**: git refuses a checkout owned by a different user, which is common in containers and shared folders. Mark it safe with `git config --global --add safe.directory <folder>`, then update the floorplan.

If you run Floorplan from CI or a script, [unattended mode](unattended.md) turns these into errors, so a map with a repo missing can't slip through.

### "floorplan/ already exists here and isn't a map"
Your project has its own folder called `floorplan`, which Floorplan won't write into. Rename your folder, or ask your agent to build the map somewhere else; the scan and build scripts accept `--out <folder>`.

### `git status` shows files under `floorplan/`
They were committed before Floorplan started ignoring the folder. Untrack them, keeping the files on disk:

```bash
git rm -r --cached floorplan
```

### Port 4378 is in use
Nothing to do. The server moves to the next free port, and the URL it prints, or that your agent gives you, is the right one.

### Stopping the background server

```bash
node floorplan/serve.mjs --stop
```

It also stops by itself two hours after the last tab closes.

### Still stuck?
[Open an issue](https://github.com/haydenschmitty/floorplan/issues/new/choose) with what you asked, what happened, which agent you used (Claude Code, Codex, DeepSeek Harness or Antigravity), and the output it showed. Please leave out anything private from your code.
