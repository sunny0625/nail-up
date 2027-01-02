#!/bin/bash
set -u
. tests/supabase/support/cli-output-history-result.sh

fail() {
  printf '%s\n' 'history result validation test failed' >&2
  exit 1
}

success='ADAPTER_RESULT ok:history-matched:20261229135531'
normalize_history_capture "$success"$'\n'"$HISTORY_CAPTURE_END_MARKER$HISTORY_CAPTURE_STDOUT_END_MARKER" 0
[ "$HISTORY_STARTER_RESULT_LINE" = "$success" ] &&
  [ "$HISTORY_STARTER_RESULT_EXIT" -eq 0 ] &&
  [ "$HISTORY_STARTER_COMPLETION_MARKER" = "STARTER_COMPLETION node_exit=0 wrapper_exit=0" ] || fail

failure='ADAPTER_RESULT fail:output-withheld'
normalize_history_capture "$failure"$'\n'"$HISTORY_CAPTURE_END_MARKER$HISTORY_CAPTURE_STDOUT_END_MARKER" 0
[ "$HISTORY_STARTER_RESULT_LINE" = "$failure" ] &&
  [ "$HISTORY_STARTER_RESULT_EXIT" -eq 1 ] &&
  [ "$HISTORY_STARTER_COMPLETION_MARKER" = "STARTER_COMPLETION node_exit=0 wrapper_exit=1" ] || fail

for invalid_capture in \
  "$success"$'\n'"$HISTORY_CAPTURE_STDOUT_END_MARKER" \
  "$success"$'\n'"$HISTORY_CAPTURE_END_MARKER" \
  "$success"$'\n'"$HISTORY_CAPTURE_END_MARKER$HISTORY_CAPTURE_STDOUT_END_MARKER$HISTORY_CAPTURE_STDOUT_END_MARKER" \
  "$success"$'\n'"$HISTORY_CAPTURE_STDERR_MARKER$HISTORY_CAPTURE_END_MARKER$HISTORY_CAPTURE_STDOUT_END_MARKER" \
  "$success"$'\n'unexpected"$HISTORY_CAPTURE_END_MARKER$HISTORY_CAPTURE_STDOUT_END_MARKER"; do
  normalize_history_capture "$invalid_capture" 0
  [ "$HISTORY_STARTER_RESULT_LINE" = "ADAPTER_RESULT fail:starter-output" ] &&
    [ "$HISTORY_STARTER_RESULT_EXIT" -eq 1 ] || fail
done

normalize_history_capture "$success"$'\n'"$HISTORY_CAPTURE_END_MARKER$HISTORY_CAPTURE_STDOUT_END_MARKER" 7
[ "$HISTORY_STARTER_RESULT_LINE" = "ADAPTER_RESULT fail:starter-output" ] &&
  [ "$HISTORY_STARTER_RESULT_EXIT" -eq 7 ] &&
  [ "$HISTORY_STARTER_COMPLETION_MARKER" = "STARTER_COMPLETION node_exit=7 wrapper_exit=7" ] || fail

normalize_history_starter_output 'ADAPTER_RESULT ok:applied:20261229135531'$'\n' 0
[ "$HISTORY_STARTER_RESULT_LINE" = "ADAPTER_RESULT fail:starter-output" ] &&
  [ "$HISTORY_STARTER_RESULT_EXIT" -eq 1 ] || fail

printf '%s\n' 'history result validation tests passed'
