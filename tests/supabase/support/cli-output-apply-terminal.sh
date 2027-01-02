#!/bin/bash
set -u
set -o pipefail
set +o history
set +x
umask 077

unset nailup_url package_name tty_state echo_probe echo_confirmation
unset restore_probe restore_confirmation entry_capture entry_output node_status
unset APPLY_STARTER_RESULT_LINE APPLY_STARTER_RESULT_EXIT APPLY_STARTER_COMPLETION_MARKER

emit_preflight_failure() {
  printf '%s\n' 'ADAPTER_RESULT fail:starter-output' >/dev/tty 2>/dev/null || :
  printf '%s\n' 'STARTER_COMPLETION node_exit=1 wrapper_exit=1' >/dev/tty 2>/dev/null || :
  exit 1
}

if [ "$#" -ne 0 ]; then
  emit_preflight_failure
fi

current_root=$(/bin/pwd -P 2>/dev/null) || emit_preflight_failure
repo_root=$(git rev-parse --show-toplevel 2>/dev/null) || emit_preflight_failure
branch=$(git branch --show-current 2>/dev/null) || emit_preflight_failure
support_root=$(cd tests/supabase/support 2>/dev/null && /bin/pwd -P) || emit_preflight_failure

required_files=(
  package.json
  tests/supabase/support/cli-output-apply-terminal.sh
  tests/supabase/support/cli-output-apply.entry.mjs
  tests/supabase/support/cli-output-apply-result.sh
  tests/supabase/support/cli-output-starter-register.mjs
  tests/supabase/support/cli-output-starter.ts
  tests/supabase/support/cli-output-stdin.ts
  tests/supabase/support/cli-output-adapter.ts
  tests/supabase/support/cli-output-extractor.ts
  tests/supabase/support/cli-output-capture.ts
  tests/supabase/support/cli-ca-preflight.ts
  tests/fixtures/approved-project-allowlist.ts
)

if [ "$current_root" != "$repo_root" ] ||
  [ "$support_root" != "$current_root/tests/supabase/support" ] ||
  [ "$branch" != "mac" ]; then
  emit_preflight_failure
fi

for required_file in "${required_files[@]}"; do
  if [ ! -f "$required_file" ] || [ -L "$required_file" ]; then
    emit_preflight_failure
  fi
done

if [ "$(node --version 2>/dev/null)" != "v26.0.0" ]; then
  emit_preflight_failure
fi

package_name=$(
  node -e 'const fs=require("node:fs"); const manifest=JSON.parse(fs.readFileSync("package.json","utf8")); process.stdout.write(typeof manifest.name === "string" ? manifest.name : "");' \
    2>/dev/null
) || emit_preflight_failure
if [ "$package_name" != "nail-up" ]; then
  emit_preflight_failure
fi
unset package_name current_root repo_root branch support_root required_file required_files

if ! . tests/supabase/support/cli-output-apply-result.sh >/dev/null 2>&1; then
  emit_preflight_failure
fi

if ! /bin/stty -a </dev/tty 2>/dev/null | /usr/bin/grep -Eq '(^|[[:space:]])echo([[:space:]]|$)'; then
  emit_preflight_failure
fi
tty_state=$(/bin/stty -g </dev/tty 2>/dev/null) || emit_preflight_failure

cleanup() {
  local cleanup_status=$?
  trap - EXIT
  trap '' HUP INT QUIT TERM TSTP
  if [ -n "${tty_state:-}" ]; then
    /bin/stty "$tty_state" </dev/tty >/dev/null 2>&1 || :
  fi
  unset nailup_url package_name tty_state echo_probe echo_confirmation
  unset restore_probe restore_confirmation entry_capture entry_output node_status
  exit "$cleanup_status"
}

handle_signal() {
  local signal_status="$1"
  trap - HUP INT QUIT TERM TSTP
  normalize_apply_starter_output "" "$signal_status"
  printf '%s\n' "$APPLY_STARTER_RESULT_LINE" >/dev/tty 2>/dev/null || :
  printf '%s\n' "$APPLY_STARTER_COMPLETION_MARKER" >/dev/tty 2>/dev/null || :
  exit "$APPLY_STARTER_RESULT_EXIT"
}

restore_terminal() {
  /bin/stty "$tty_state" </dev/tty 2>/dev/null || return 1
  restored_state=$(/bin/stty -g </dev/tty 2>/dev/null) || return 1
  [ "$restored_state" = "$tty_state" ]
}

trap cleanup EXIT
trap 'handle_signal 129' HUP
trap 'handle_signal 130' INT
trap 'handle_signal 131' QUIT
trap 'handle_signal 143' TERM
trap 'handle_signal 148' TSTP

/bin/stty -echo </dev/tty 2>/dev/null || emit_preflight_failure
if /bin/stty -a </dev/tty 2>/dev/null | /usr/bin/grep -Eq '(^|[[:space:]])echo([[:space:]]|$)'; then
  emit_preflight_failure
fi
printf '%s' 'Echo-off test: type HIDDEN-CHECK and press Return. It must not appear: ' >/dev/tty ||
  emit_preflight_failure
IFS= read -r echo_probe </dev/tty || emit_preflight_failure
printf '\n' >/dev/tty
if [ "$echo_probe" != "HIDDEN-CHECK" ]; then
  emit_preflight_failure
fi
printf '%s' 'If HIDDEN-CHECK was not visible, type HIDDEN-OK; otherwise press Ctrl+C: ' >/dev/tty ||
  emit_preflight_failure
IFS= read -r echo_confirmation </dev/tty || emit_preflight_failure
printf '\n' >/dev/tty
if [ "$echo_confirmation" != "HIDDEN-OK" ]; then
  emit_preflight_failure
fi

restore_terminal || emit_preflight_failure
if ! /bin/stty -a </dev/tty 2>/dev/null | /usr/bin/grep -Eq '(^|[[:space:]])echo([[:space:]]|$)'; then
  emit_preflight_failure
fi
printf '%s' 'Echo-on test: type RESTORE-CHECK and press Return. It must appear: ' >/dev/tty ||
  emit_preflight_failure
IFS= read -r restore_probe </dev/tty || emit_preflight_failure
printf '\n' >/dev/tty
if [ "$restore_probe" != "RESTORE-CHECK" ]; then
  emit_preflight_failure
fi
printf '%s' 'If RESTORE-CHECK was visible, type RESTORE-OK; otherwise press Ctrl+C: ' >/dev/tty ||
  emit_preflight_failure
IFS= read -r restore_confirmation </dev/tty || emit_preflight_failure
printf '\n' >/dev/tty
if [ "$restore_confirmation" != "RESTORE-OK" ]; then
  emit_preflight_failure
fi

/bin/stty -echo </dev/tty 2>/dev/null || emit_preflight_failure
if /bin/stty -a </dev/tty 2>/dev/null | /usr/bin/grep -Eq '(^|[[:space:]])echo([[:space:]]|$)'; then
  emit_preflight_failure
fi
nailup_url=''
printf '%s' 'nail-up-dev Database_URL (hidden): ' >/dev/tty || emit_preflight_failure
IFS= read -r -s nailup_url </dev/tty
read_status=$?
printf '\n' >/dev/tty
restore_terminal || emit_preflight_failure
if [ "$read_status" -ne 0 ] || [ -z "$nailup_url" ]; then
  emit_preflight_failure
fi
if ! /bin/stty -a </dev/tty 2>/dev/null | /usr/bin/grep -Eq '(^|[[:space:]])echo([[:space:]]|$)'; then
  emit_preflight_failure
fi
printf '%s\n' 'Terminal echo restoration verified.' >/dev/tty || emit_preflight_failure
unset echo_probe echo_confirmation restore_probe restore_confirmation read_status

entry_capture=$(
  printf '%s\n' "$nailup_url" |
    node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-strip-types \
      tests/supabase/support/cli-output-apply.entry.mjs \
      2> >(
        if stderr_bytes=$(
          /bin/cat 2>/dev/null |
            /usr/bin/wc -c 2>/dev/null |
            /usr/bin/tr -d '[:space:]' 2>/dev/null
        ); then
          if [ "$stderr_bytes" != "0" ]; then
            printf '\035'
          fi
        else
          printf '\035'
        fi
        printf '\034'
      2>/dev/null) |
    /usr/bin/head -c 1024 2>/dev/null
  pipeline_status=( "${PIPESTATUS[@]}" )
  node_status="${pipeline_status[1]}"
  if [ "${pipeline_status[0]}" -ne 0 ] || [ "${pipeline_status[2]}" -ne 0 ]; then
    node_status=1
  fi
  printf '\036' 2>/dev/null || node_status=1
  exit "$node_status"
)
node_status=$?
unset nailup_url

if ! restore_terminal; then
  node_status=1
fi
normalize_apply_capture "$entry_capture" "$node_status"
entry_status=$APPLY_STARTER_RESULT_EXIT
if ! printf '%s\n' "$APPLY_STARTER_RESULT_LINE" >/dev/tty; then
  exit 1
fi
if ! printf '%s\n' "$APPLY_STARTER_COMPLETION_MARKER" >/dev/tty; then
  exit 1
fi
unset entry_capture node_status entry_status restored_state
exit "$APPLY_STARTER_RESULT_EXIT"
