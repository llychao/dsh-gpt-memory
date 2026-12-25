#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STORE="$ROOT/android/src/main/java/com/dsh/memory/MemoryStore.java"
UI="$ROOT/android/src/main/java/com/dsh/memory/MemoryActivity.java"
grep -q 'class MemoryStore' "$STORE"
grep -q 'MAX_ITEMS = 500' "$STORE"
grep -q 'buildContext(Context c, String query, int maxTokens)' "$STORE"
grep -q 'class MemoryActivity' "$UI"
grep -q 'MemoryStore.delete' "$UI"
grep -q 'consumer-rules.pro' "$ROOT/android/build.gradle"
grep -q 'NOT encrypted' "$ROOT/README.md"
echo "DSH Memory source smoke checks passed"
