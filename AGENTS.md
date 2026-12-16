# Agent Instructions — `floorplan`

## Mandatory Documentation Sync Rule
Whenever you add, rename, or remove:
- Documentation guides under `docs/`
- Skill scripts, viewer features, or unattended CLI flags (`skills/floorplan/`)

You **MUST** update `docs/README.md` and the relevant guide in `docs/` in the **same commit**.
- `tests/docs-sync.test.mjs` runs automatically under `npm test` (`node --test`) and CI (`.github/workflows/test.yml`), failing if any `docs/*.md` guide is not indexed in `docs/README.md`. Never weaken or bypass it.

## Workspace Rules
- Follow `c:\dev\AGENTS.md` to update `c:\dev\portfolio.html` on architectural changes.
