#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STORE="$ROOT/android/src/main/java/com/dsh/memory/MemoryStore.java"
UI="$ROOT/android/src/main/java/com/dsh/memory/MemoryActivity.java"
check() {
  local label="$1"; shift
  if "$@"; then echo "PASS: $label"; else echo "FAIL: $label"; exit 1; fi
}
check "MemoryStore class" grep -q 'class MemoryStore' "$STORE"
check "500-item cap" grep -q 'MAX_ITEMS = 500' "$STORE"
check "context builder" grep -q 'buildContext(Context c, String query, int maxTokens)' "$STORE"
check "CJK tokenizer" grep -q 'queryTerms(String query)' "$STORE"
check "mixed-script test fixture" grep -q 'iPhone手机' "$STORE"
check "Unicode Han character class" grep -Fq 'IsHan' "$STORE"
check "MemoryActivity class" grep -q 'class MemoryActivity' "$UI"
check "delete action" grep -q 'MemoryStore.delete' "$UI"
check "consumer rules" grep -q 'consumer-rules.pro' "$ROOT/android/build.gradle"
check "unencrypted storage disclosure" bash -c "grep -Eiq 'NOT encrypted|未提供.*加密|未加密' \"$ROOT/README.md\" \"$ROOT/README.zh-CN.md\""
echo "DSH Memory source smoke checks passed"
