# tutor_pet

Desktop vocabulary-tutor pet app: Tauri v2 (Rust shell) + React 18 + TypeScript + Vite +
Tailwind. State via zustand, data via @tanstack/react-query, storage via tauri-plugin-sql.
`mcp_server/` holds the vocab MCP server; `src-tauri/` is the Rust side.

## Commands
- Dev (web only): `npm run dev` · Dev (full app): `npm run tauri dev`
- Build / typecheck: `npm run build` (runs `tsc && vite build`)
- Quick typecheck: `npm run typecheck`
- Tests: none configured yet — `npm run build` is the objective CI signal.
- Rust side: `cargo check` in `src-tauri/`

## Dual-Agent Workflow
This repo follows the global Claude+Codex standard (~/.claude/CLAUDE.md, ~/.codex/AGENTS.md).
- Tickets: `.agents/tickets/T-xxx-<slug>.md` (template: `_template.md`). Done tickets → `.agents/tickets/done/`.
- Branches: `claude/T-xxx-slug` | `codex/T-xxx-slug`. Commits: `claude:` / `codex:` prefix.
- All merges to main via squash PR. Codex worktrees live in `.worktrees/` (gitignored).
- Test: `npm run build` · Lint: `npm run typecheck` · Format: (none configured)
