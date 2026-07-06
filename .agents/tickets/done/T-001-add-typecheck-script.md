# T-001: Add typecheck npm script

**Goal:** Expose a fast TypeScript typecheck as `npm run typecheck` so agents and CI can lint without a full build.

**Files in scope:** `package.json`, `CLAUDE.md`, `.agents/tickets/` (ticket archival)

**Do NOT touch:** `src/**`, `src-tauri/**`, `mcp_server/**`, `.github/**`, `index.html`, any config files not listed in scope

**Acceptance criteria:**
- [ ] `package.json` has a `typecheck` script running `tsc --noEmit`
- [ ] CLAUDE.md "Quick typecheck" line says `npm run typecheck` instead of `npx tsc --noEmit`, and the Dual-Agent Workflow "Lint:" entry matches
- [ ] This ticket file committed and moved to `.agents/tickets/done/`

**Verify:** `npm run typecheck`

**Owner:** codex
