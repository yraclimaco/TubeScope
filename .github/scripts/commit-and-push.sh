#!/usr/bin/env bash
# Usage: commit-and-push.sh <path> <message>. Commits one path as the Actions bot, if it changed.
set -euo pipefail
git add "$1"
if git diff --cached --quiet; then
  echo "Nothing to commit in $1"
  exit 0
fi
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git commit -m "$2 [skip ci]"
git pull --rebase --autostash
git push
