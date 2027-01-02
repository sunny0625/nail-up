#!/bin/bash
set -u
. tests/supabase/support/cli-output-apply-result.sh

fail() {
  printf '%s\n' 'apply result validation test failed' >&2
  exit 1
}

success='ADAPTER_RESULT ok:applied:20261229135531'
normalize_apply_starter_output "$success"$'\n' 0
[ "$APPLY_STARTER_RESULT_LINE" = "$success" ] &&
  [ "$APPLY_STARTER_RESULT_EXIT" -eq 0 ] &&
  [ "$APPLY_STARTER_COMPLETION_MARKER" = "STARTER_COMPLETION node_exit=0 wrapper_exit=0" ] || fail

failure='ADAPTER_RESULT fail:starter-ca-preflight'
normalize_apply_starter_output "$failure"$'\n' 0
[ "$APPLY_STARTER_RESULT_LINE" = "$failure" ] &&
  [ "$APPLY_STARTER_RESULT_EXIT" -eq 1 ] &&
  [ "$APPLY_STARTER_COMPLETION_MARKER" = "STARTER_COMPLETION node_exit=0 wrapper_exit=1" ] || fail

normalize_apply_capture "$success"$'\n'"$APPLY_CAPTURE_END_MARKER$APPLY_CAPTURE_STDOUT_END_MARKER" 0
[ "$APPLY_STARTER_RESULT_LINE" = "$success" ] &&
  [ "$APPLY_STARTER_RESULT_EXIT" -eq 0 ] || fail

normalize_apply_capture "$success"$'\n' 0
[ "$APPLY_STARTER_RESULT_LINE" = "ADAPTER_RESULT fail:starter-output" ] &&
  [ "$APPLY_STARTER_RESULT_EXIT" -eq 1 ] &&
  [ "$APPLY_STARTER_COMPLETION_MARKER" = "STARTER_COMPLETION node_exit=0 wrapper_exit=1" ] || fail

normalize_apply_capture "$success"$'\n'"$APPLY_CAPTURE_STDERR_MARKER$APPLY_CAPTURE_END_MARKER$APPLY_CAPTURE_STDOUT_END_MARKER" 0
[ "$APPLY_STARTER_RESULT_LINE" = "ADAPTER_RESULT fail:starter-output" ] &&
  [ "$APPLY_STARTER_RESULT_EXIT" -eq 1 ] &&
  [ "$APPLY_STARTER_COMPLETION_MARKER" = "STARTER_COMPLETION node_exit=0 wrapper_exit=1" ] || fail

normalize_apply_capture "$success"$'\n'"$APPLY_CAPTURE_END_MARKER$APPLY_CAPTURE_STDOUT_END_MARKER$APPLY_CAPTURE_STDOUT_END_MARKER" 0
[ "$APPLY_STARTER_RESULT_LINE" = "ADAPTER_RESULT fail:starter-output" ] &&
  [ "$APPLY_STARTER_RESULT_EXIT" -eq 1 ] &&
  [ "$APPLY_STARTER_COMPLETION_MARKER" = "STARTER_COMPLETION node_exit=0 wrapper_exit=1" ] || fail

for invalid in \
  'ADAPTER_RESULT ok:dry-run-pending:20261229135531' \
  '{"ok":true,"outcome":"FINISHED","versions":["20261229135531"]}' \
  '{"ok":false,"reason":"synthetic-private"}' \
  'ADAPTER_RESULT fail:synthetic-private' \
  'Applying migration 20261229135531_private_schema_and_helpers.sql...' \
  $'ADAPTER_RESULT ok:applied:20261229135531\nsynthetic stderr canary'; do
  normalize_apply_starter_output "$invalid"$'\n' 0
  [ "$APPLY_STARTER_RESULT_LINE" = "ADAPTER_RESULT fail:starter-output" ] &&
    [ "$APPLY_STARTER_RESULT_EXIT" -eq 1 ] ||
    fail
  case "$APPLY_STARTER_RESULT_LINE$APPLY_STARTER_COMPLETION_MARKER" in
    *synthetic*|*Applying*) fail ;;
  esac
done

normalize_apply_starter_output "$success"$'\n' 1
[ "$APPLY_STARTER_RESULT_LINE" = "ADAPTER_RESULT fail:starter-output" ] &&
  [ "$APPLY_STARTER_RESULT_EXIT" -eq 1 ] &&
  [ "$APPLY_STARTER_COMPLETION_MARKER" = "STARTER_COMPLETION node_exit=1 wrapper_exit=1" ] || fail

printf '%s\n' 'apply result validation tests passed'
