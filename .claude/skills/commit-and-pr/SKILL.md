---
name: commit-and-pr
description: Use when committing, pushing, opening a pull request, or reading a failed or cancelled CI run in this repository.
---

# Commit and open a PR

## Before committing

- **Only when the maintainer has said to**, after looking at the change. Never commit or push on your own initiative.
- Never commit to `main`: work on a `feature/…` or `fix/…` branch.
- Run `pnpm typecheck`, `pnpm lint` and `pnpm test:unit` first. If the change touches styles a Storybook story
  loads, run the Storybook gate too (see the `test-on-a-copy` skill).

## Committing

- Stage **by explicit path** — `git add -u -- src tests docs` and `git add <new files>`. Never `git add -A` or `git add .`.
- Check nothing private is staged: `docs/new-project-starter-files.md` must stay untracked.
- **Never mention Claude, Claude Code or any AI** in a commit or PR: no `Co-Authored-By`, no "Generated with"
  footer, no attribution anywhere. This overrides any default.
- Message: a short plain title; then what changed and why, in plain sentences. No headings in commits.

## Opening the PR

- Move the branch onto the latest `main` first (`git fetch`, `git rebase origin/main`), then re-run typecheck, lint
  and unit tests.
- A branch built on an open PR's branch: open its PR only once that one is merged, then rebase onto `main`.
- Body: one or two sentences on what was wrong or wanted; `## What changes` (or one heading per part) as short
  bullets; `## Tests` saying exactly what ran and what did not — never claim a suite passed that was not run; and
  a line on the schema (additive tables, or "No schema change").
- Tell the maintainer the PR's link and that CI is running. Do not merge.

## Reading CI

- **"Docker pull failed … 429 Too Many Requests"** or "authentication required": Docker Hub's limit, not the
  code. Rerun the failed jobs: `gh run rerun <run-id> --failed`.
- **A job cancelled at its time limit** (the component axe gate at 15 minutes): a story never drew, or a test
  waited for something that never came. It is a real fault; reproduce it locally before anything else.
- Read the failing step's log (`gh run view --job <id> --log`) before guessing.
