---
name: test-on-a-copy
description: Use before running browser (Playwright) tests, the Storybook axe gate, a seed, or taking screenshots of the built site. Builds the current changes in a separate worktree on the throwaway dd2_e2e database and port 3100, so the maintainer's dev server (:3000, dd2_dev) is never touched.
---

# Test on a copy

The maintainer's dev server runs on :3000 from the main tree, on the `dd2_dev` database. Browser tests and
seeds have written to `dd2_dev` before, more than once, when one environment variable was missed. Everything
here exists to make that impossible.

## Rules — no exceptions

- **Never** run a seed, Playwright, or `next start` against `dd2_dev`, and never stop or restart the :3000 server.
- **Every** command that seeds or runs Playwright starts like this, in this order, with nothing that can fail before it:

  ```bash
  set -euo pipefail
  source ~/.nvm/nvm.sh >/dev/null && nvm use >/dev/null
  cd <the copy>
  export DATABASE_URI='postgres:///dd2_e2e?host=/var/run/postgresql' PORT=3100
  set -a; . ./.env; set +a
  [[ "$DATABASE_URI" == *dd2_e2e* ]] || exit 1
  ```

  Never join the setup with `&&` and the rest with `;`: a failed step then skips the setup and runs the rest.

- Do not switch the main tree's branch while it has schema changes the dev server has pushed: its next
  start offers to drop the other branch's tables.
- Run long suites only after the maintainer has looked at the change, unless told otherwise. CI runs everything.

## Steps

1. **Build the copy:** `bash .claude/skills/test-on-a-copy/copy.sh` from the main tree. It makes or refreshes
   `../<repo>-copy`, applies uncommitted changes, seeds a fresh `dd2_e2e`, and builds (about 2 minutes).
2. **Browser tests:** in the copy, after the setup above:
   `pnpm exec playwright test <specs> --workers=3 --reporter=line`. Playwright starts the built server itself.
   The whole suite takes about 6 minutes; run it only when asked or when a change touches shared pieces.
3. **Storybook axe gate** — run it whenever a change touches a stylesheet or component that a story loads
   (anything under `src/components`, `src/blocks`, `src/admin` with a `.stories.tsx`, or shared admin styles):
   `STORYBOOK_PORT=6016 CI= pnpm exec playwright test -c playwright.storybook.config.ts` (about 5 minutes).
   Storybook (Vite) cannot follow `@/` inside a CSS `composes`; a story that never draws makes CI wait
   15 minutes and cancel.
4. **Screenshots:** start `pnpm exec next start -p 3100` in the background from the copy (after the setup),
   drive it with a small Playwright script, and look at the pictures before calling anything done.
   Stop only the server you started, by its process id.
5. **Clean up:** `git worktree remove --force ../<repo>-copy`, then
   `dropdb -h /var/run/postgresql dd2_e2e && createdb -h /var/run/postgresql dd2_e2e`. Check port 3100 is free.

## Reading failures

- A flake that also fails on `main` is not this change's: say so, with the evidence.
- Repeat a failing test with `--repeat-each=10` before believing or dismissing it.
- An axe failure that only sometimes appears is usually checking before something is drawn or repaired:
  wait for the finished state, never loosen the check.
