#!/usr/bin/env bash
# Build the working tree — committed AND uncommitted changes — in a second worktree beside this one, on
# the throwaway dd2_e2e database, so nothing touches the maintainer's dev server (:3000) or dd2_dev.
# Usage: bash .claude/skills/test-on-a-copy/copy.sh   (from the main tree, Node 24 active)
set -euo pipefail
MAIN=$(git rev-parse --show-toplevel)
COPY="$MAIN-copy"
LOGS="${TMPDIR:-/tmp}/dd2-copy"
mkdir -p "$LOGS"
cd "$MAIN"

# The copy: this commit, then this tree's changes and new files on top.
[ -d "$COPY" ] || git worktree add -q --detach "$COPY" HEAD
git -C "$COPY" checkout -q --detach "$(git rev-parse HEAD)"
git -C "$COPY" checkout -q -- .
git -C "$COPY" clean -fdq src tests
git diff HEAD --binary > "$LOGS/wip.patch"
[ ! -s "$LOGS/wip.patch" ] || git -C "$COPY" apply "$LOGS/wip.patch"
git ls-files -o --exclude-standard -z | while IFS= read -r -d '' f; do
  mkdir -p "$COPY/$(dirname "$f")"
  cp "$f" "$COPY/$f"
done

cd "$COPY"
[ -d node_modules ] || pnpm install --offline --frozen-lockfile >/dev/null 2>&1

# Its own .env: the secrets it needs, and the test database — never dd2_dev.
grep -E '^(PAYLOAD_SECRET|SEED_ADMIN_EMAIL|SEED_ADMIN_PASSWORD)=' "$MAIN/.env" | awk -F= '!s[$1]++' > .env
printf '\nDATABASE_URI=postgres:///dd2_e2e?host=/var/run/postgresql\nNEXT_PUBLIC_SERVER_URL=http://localhost:3100\nTRANSLATION_ENGINE=fake\n' >> .env

export DATABASE_URI='postgres:///dd2_e2e?host=/var/run/postgresql' PORT=3100
[[ "$DATABASE_URI" == *dd2_e2e* ]] || exit 1
dropdb -h /var/run/postgresql dd2_e2e 2>/dev/null || true
createdb -h /var/run/postgresql dd2_e2e
timeout 120 pnpm run seed </dev/null > "$LOGS/seed.log" 2>&1
grep -q "seed complete" "$LOGS/seed.log" || { tail -20 "$LOGS/seed.log"; exit 1; }
pnpm build > "$LOGS/build.log" 2>&1 || { tail -20 "$LOGS/build.log"; exit 1; }
echo "built: $COPY (database dd2_e2e, port 3100)"
