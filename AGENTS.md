# AGENTS.md — guidance for coding agents

## Ground rules
- **Verify the real behavior, not just a green build.** Passing tests, lint and `npm run build` are necessary but not
  sufficient: exercise the changed flow (run the route/script, check the rendered output, query the data) and say in
  the PR exactly what you verified and how. Don't claim something works unless you observed it working.
- Keep changes scoped to the task. Don't touch unrelated files, and don't change billing, auth, or render-credit
  logic without calling it out explicitly in the PR description.
- Check what depends on code before you change it (see the code graph below), then run the tests that cover those dependents.

## Code graph (Graphify): read before editing

A local, AST-only code graph of this repo (no LLM, no network, ~5 s). Use it to find blast radius
**before** you change a shared function, route, Prisma model or env var. It is a map, not proof:
confirm anything important with `rg` and run the relevant tests.

**Build / refresh (always before relying on it; the graph is not committed):**
```bash
uvx --from graphifyy==0.9.76 graphify update .        # writes graphify-out/ (gitignored)
python3 scripts/graphify-overlay.py .                  # adds Prisma models, /api URL callers, render.yaml env vars
```
Re-run both after `git pull` or large edits. `GRAPH_REPORT.md` line "Built from commit" must match `git rev-parse --short HEAD`.
Never set LLM keys for graphify and never run `graphify extract`, `label` or `/graphify` (those send code to an LLM).

**Before editing:**
1. Skim `graphify-out/GRAPH_REPORT.md` (god nodes: `getActor`, `JobError`, `StudioApp`, `withDevice`, `prisma`, `readEnv`).
2. For each symbol/file you will change, run:
   - `graphify explain "<symbol or file>"` → exact direct callers/importers with file:line (most reliable).
   - `graphify affected "<symbol>" --depth 2` → transitive impact. Depth ≥2 fans out through file-level imports
     (e.g. anything importing `JobError` from `lib/render-job.ts`); treat it as a list to triage, not a to-do list.
   - Prisma: `graphify explain "model RenderJob"`; env: `graphify explain "env STRIPE_SECRET_KEY"`;
     API route: `graphify explain "media/[id]/route.ts"` (shows fetch/DTO URL callers via the overlay).
3. Known blind spots — check these with `rg` yourself:
   - `graphify affected` can omit a direct caller that `explain` shows; always run `explain` too.
   - Calls inside test `it()`/`describe()` callbacks appear only as file-level imports.
   - Dynamic access (`prisma[model]`, computed URLs, string-keyed lookups), JSX props, CSS, `.github/workflows/*`,
     `docker-compose.yml`, `next.config.ts` behaviour, and runtime config are not modelled.
   - `graphify query "<natural language>"` is keyword BFS and often seeds unrelated nodes; prefer `explain`/`affected`.
4. In the PR description, list the dependents you checked and the tests you ran for them.
