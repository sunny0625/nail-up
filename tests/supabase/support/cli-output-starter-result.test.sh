#!/bin/bash
set -u
. tests/supabase/support/cli-output-starter-result.sh

fail() {
  printf '%s\n' 'starter result validation test failed' >&2
  exit 1
}

success='ADAPTER_RESULT ok:dry-run-pending:20261229135531'
normalize_starter_output "$success"$'\n' 0
[ "$STARTER_RESULT_LINE" = "$success" ] &&
  [ "$STARTER_RESULT_EXIT" -eq 0 ] &&
  [ "$STARTER_COMPLETION_MARKER" = "STARTER_COMPLETION node_exit=0 wrapper_exit=0" ] || fail

clean_capture=$(
  printf '%s\n' "$success" 2> >(if IFS= read -r -n 1 stderr_byte; then printf '\035'; fi
                                 while IFS= read -r stderr_line; do :; done
                                 printf '\034')
  clean_status=$?
  exit "$clean_status"
)
clean_status=$?
case "$clean_capture" in
  *$'\034') clean_output=${clean_capture%$'\034'} ;;
  *) fail ;;
esac
normalize_starter_output "$clean_output" "$clean_status"
[ "$STARTER_RESULT_LINE" = "$success" ] &&
  [ "$STARTER_COMPLETION_MARKER" = "STARTER_COMPLETION node_exit=0 wrapper_exit=0" ] || fail

failure='ADAPTER_RESULT fail:starter-ca-preflight'
normalize_starter_output "$failure"$'\n' 0
[ "$STARTER_RESULT_LINE" = "$failure" ] &&
  [ "$STARTER_RESULT_EXIT" -eq 1 ] &&
  [ "$STARTER_COMPLETION_MARKER" = "STARTER_COMPLETION node_exit=0 wrapper_exit=1" ] || fail

no_pending='ADAPTER_RESULT fail:no-pending-migrations'
normalize_starter_output "$no_pending"$'\n' 0
[ "$STARTER_RESULT_LINE" = "$no_pending" ] &&
  [ "$STARTER_RESULT_EXIT" -eq 1 ] &&
  [ "$STARTER_COMPLETION_MARKER" = "STARTER_COMPLETION node_exit=0 wrapper_exit=1" ] || fail

observed_json='{"ok":false,"reason":"stdout-unrecognised"}'
normalize_starter_output "$observed_json"$'\n' 0
[ "$STARTER_RESULT_LINE" = "ADAPTER_RESULT fail:starter-output" ] &&
  [ "$STARTER_RESULT_EXIT" -eq 1 ] &&
  [ "$STARTER_COMPLETION_MARKER" = "STARTER_COMPLETION node_exit=0 wrapper_exit=1" ] || fail

internal_success='{"ok":true,"outcome":"DRY_RUN_PENDING","versions":["20261229135531"],"unexpected":{"hasRoles":false,"hasSeeds":false,"hasVault":false,"hasExtraMigrations":false}}'
normalize_starter_output "$internal_success"$'\n' 0
[ "$STARTER_RESULT_LINE" = "ADAPTER_RESULT fail:starter-output" ] &&
  [ "$STARTER_RESULT_EXIT" -eq 1 ] &&
  [ "$STARTER_COMPLETION_MARKER" = "STARTER_COMPLETION node_exit=0 wrapper_exit=1" ] || fail

normalize_starter_output 'synthetic node startup diagnostic' 127
[ "$STARTER_RESULT_LINE" = "ADAPTER_RESULT fail:starter-output" ] &&
  [ "$STARTER_RESULT_EXIT" -eq 127 ] &&
  [ "$STARTER_COMPLETION_MARKER" = "STARTER_COMPLETION node_exit=127 wrapper_exit=127" ] || fail

normalize_starter_output "" 0
[ "$STARTER_RESULT_LINE" = "ADAPTER_RESULT fail:starter-output" ] &&
  [ "$STARTER_RESULT_EXIT" -eq 1 ] &&
  [ "$STARTER_COMPLETION_MARKER" = "STARTER_COMPLETION node_exit=0 wrapper_exit=1" ] || fail

for invalid in \
  '{"ok":true,"outcome":"DRY_RUN_PENDING","versions":["20261229135531"]}' \
  '{"ok":false,"reason":"synthetic-private"}' \
  'ADAPTER_RESULT fail:synthetic-private' \
  'ADAPTER_RESULT ok:dry-run-pending' \
  'ADAPTER_RESULT ok:dry-run-pending:20261229135531' \
  'arbitrary synthetic stderr diagnostic' \
  'ADAPTER_RESULT fail:starter-ca-preflight
synthetic stderr diagnostic' \
  'ADAPTER_RESULT ok:dry-run-pending:20261229135531

'; do
  normalize_starter_output "$invalid" 1
  [ "$STARTER_RESULT_LINE" = "ADAPTER_RESULT fail:starter-output" ] &&
    [ "$STARTER_RESULT_EXIT" -eq 1 ] ||
    fail
  case "$STARTER_RESULT_LINE$STARTER_COMPLETION_MARKER" in
    *synthetic*) fail ;;
  esac
done

synthetic_url=$(printf '%s%s%s%s' 'postgresql' '://' 'synthetic-user:synthetic-private-url-canary' '@host.invalid/postgres')
normalize_starter_output "$synthetic_url" 0
[ "$STARTER_RESULT_LINE" = "ADAPTER_RESULT fail:starter-output" ] &&
  [ "$STARTER_RESULT_LINE$STARTER_COMPLETION_MARKER" != *"synthetic-private-url-canary"* ] || fail
unset synthetic_url

normalize_starter_output "$success"$'\n' 1
[ "$STARTER_RESULT_LINE" = "ADAPTER_RESULT fail:starter-output" ] &&
  [ "$STARTER_RESULT_EXIT" -eq 1 ] &&
  [ "$STARTER_COMPLETION_MARKER" = "STARTER_COMPLETION node_exit=1 wrapper_exit=1" ] || fail

captured=$(
  printf '%s\n\n' "$success"
  printf '\034'
  exit 7
)
captured_status=$?
case "$captured" in
  *$'\034') captured_output=${captured%$'\034'} ;;
  *) fail ;;
esac
[ "$captured_status" -eq 7 ] &&
  [ "$captured_output" = "$success"$'\n\n' ] || fail
normalize_starter_output "$captured_output" "$captured_status"
[ "$STARTER_RESULT_LINE" = "ADAPTER_RESULT fail:starter-output" ] &&
  [ "$STARTER_COMPLETION_MARKER" = "STARTER_COMPLETION node_exit=7 wrapper_exit=7" ] || fail

stderr_capture=$(
  {
    printf '%s\n' "$success"
    printf '%s\n' 'synthetic-stderr-canary' >&2
  } 2> >(if IFS= read -r -n 1 stderr_byte; then printf '\035'; fi
         while IFS= read -r stderr_line; do :; done
         printf '\034')
  stderr_status=$?
  exit "$stderr_status"
)
stderr_status=$?
case "$stderr_capture" in
  *$'\034') stderr_output=${stderr_capture%$'\034'} ;;
  *) fail ;;
esac
case "$stderr_output" in
  *$'\035'*) ;;
  *) fail ;;
esac
normalize_starter_output "$stderr_output" "$stderr_status"
[ "$STARTER_RESULT_LINE" = "ADAPTER_RESULT fail:starter-output" ] &&
  [ "$STARTER_RESULT_LINE$STARTER_COMPLETION_MARKER" != *"synthetic-stderr-canary"* ] || fail

normalize_starter_output "$failure"$'\n'"Error: starter-failed" 1
[ "$STARTER_RESULT_LINE" = "ADAPTER_RESULT fail:starter-output" ] &&
  [ "$STARTER_RESULT_LINE" != *"Error: starter-failed"* ] || fail

printf '%s\n' 'starter result validation tests passed'
