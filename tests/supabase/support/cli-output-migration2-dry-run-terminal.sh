#!/bin/bash
set -u
set -o pipefail
set +o history
set +x
umask 077

emit_failure() {
  printf '%s\n' 'ADAPTER_RESULT fail:starter-output' >/dev/tty 2>/dev/null || :
  printf '%s\n' 'STARTER_COMPLETION node_exit=1 wrapper_exit=1' >/dev/tty 2>/dev/null || :
  exit 1
}

[ "$#" -eq 0 ] || emit_failure
current_root=$(/bin/pwd -P 2>/dev/null) || emit_failure
repo_root=$(git rev-parse --show-toplevel 2>/dev/null) || emit_failure
branch=$(git branch --show-current 2>/dev/null) || emit_failure
support_root=$(cd tests/supabase/support 2>/dev/null && /bin/pwd -P) || emit_failure
required_files=(
  package.json
  tests/supabase/support/cli-output-migration2-dry-run-terminal.sh
  tests/supabase/support/cli-output-migration2-dry-run.entry.mjs
  tests/supabase/support/cli-output-migration2-dry-run-result.sh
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
  emit_failure
fi
for required_file in "${required_files[@]}"; do
  [ -f "$required_file" ] && [ ! -L "$required_file" ] || emit_failure
done
 [ "$(node --version 2>/dev/null)" = "v26.0.0" ] || emit_failure
package_name=$(
  node -e 'const fs=require("node:fs"); const manifest=JSON.parse(fs.readFileSync("package.json","utf8")); process.stdout.write(typeof manifest.name === "string" ? manifest.name : "");' \
    2>/dev/null
) || emit_failure
[ "$package_name" = "nail-up" ] || emit_failure
unset package_name current_root repo_root branch support_root required_file required_files

. tests/supabase/support/cli-output-migration2-dry-run-result.sh >/dev/null 2>&1 || emit_failure
tty_state=$(/bin/stty -g </dev/tty 2>/dev/null) || emit_failure

cleanup() {
  local status=$?
  trap - EXIT HUP INT QUIT TERM
  [ -z "${tty_state:-}" ] || /bin/stty "$tty_state" </dev/tty >/dev/null 2>&1 || :
  unset nailup_url tty_state entry_capture node_status
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' HUP INT QUIT TERM

restore_terminal() {
  /bin/stty "$tty_state" </dev/tty 2>/dev/null || return 1
  restored=$(/bin/stty -g </dev/tty 2>/dev/null) || return 1
  [ "$restored" = "$tty_state" ]
}

/bin/stty -echo </dev/tty 2>/dev/null || emit_failure
if /bin/stty -a </dev/tty 2>/dev/null | /usr/bin/grep -Eq '(^|[[:space:]])echo([[:space:]]|$)'; then
  emit_failure
fi
printf '%s' 'Echo-off test: type HIDDEN-CHECK and press Return. It must not appear: ' >/dev/tty || emit_failure
IFS= read -r echo_probe </dev/tty || emit_failure
printf '\n' >/dev/tty
[ "$echo_probe" = "HIDDEN-CHECK" ] || emit_failure
restore_terminal || emit_failure
if /bin/stty -a </dev/tty 2>/dev/null | /usr/bin/grep -Eq '(^|[[:space:]])echo([[:space:]]|$)' >/dev/null 2>&1; then
  :
else
  emit_failure
fi
printf '%s' 'If HIDDEN-CHECK was not visible, type HIDDEN-OK; otherwise press Ctrl+C: ' >/dev/tty || emit_failure
IFS= read -r echo_confirmation </dev/tty || emit_failure
printf '\n' >/dev/tty
[ "$echo_confirmation" = "HIDDEN-OK" ] || emit_failure
printf '%s' 'Echo-on test: type RESTORE-CHECK and press Return. It must appear: ' >/dev/tty || emit_failure
IFS= read -r restore_probe </dev/tty || emit_failure
printf '\n' >/dev/tty
[ "$restore_probe" = "RESTORE-CHECK" ] || emit_failure
printf '%s' 'If RESTORE-CHECK was visible, type RESTORE-OK; otherwise press Ctrl+C: ' >/dev/tty || emit_failure
IFS= read -r restore_confirmation </dev/tty || emit_failure
printf '\n' >/dev/tty
[ "$restore_confirmation" = "RESTORE-OK" ] || emit_failure
/bin/stty -echo </dev/tty 2>/dev/null || emit_failure
if /bin/stty -a </dev/tty 2>/dev/null | /usr/bin/grep -Eq '(^|[[:space:]])echo([[:space:]]|$)'; then
  emit_failure
fi
printf '%s' 'nail-up-dev Database_URL (hidden): ' >/dev/tty || emit_failure
if /bin/stty -a </dev/tty 2>/dev/null | /usr/bin/grep -Eq '(^|[[:space:]])echo([[:space:]]|$)'; then
  emit_failure
fi
IFS= read -r nailup_url </dev/tty
read_status=$?
printf '\n' >/dev/tty
restore_terminal || emit_failure
[ "$read_status" -eq 0 ] && [ -n "$nailup_url" ] || emit_failure

entry_capture=$(
  printf '%s\n' "$nailup_url" |
    node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-strip-types \
      tests/supabase/support/cli-output-migration2-dry-run.entry.mjs \
      2> >(
        if stderr_bytes=$(/bin/cat 2>/dev/null | /usr/bin/wc -c 2>/dev/null | /usr/bin/tr -d '[:space:]' 2>/dev/null); then
          [ "$stderr_bytes" = "0" ] || printf '\035'
        else
          printf '\035'
        fi
        printf '\034'
      2>/dev/null) |
    /usr/bin/head -c 1024 2>/dev/null
  pipeline_status=( "${PIPESTATUS[@]}" )
  node_status="${pipeline_status[1]}"
  [ "${pipeline_status[0]}" -eq 0 ] && [ "${pipeline_status[2]}" -eq 0 ] || node_status=1
  printf '\036'
  exit "$node_status"
)
node_status=$?
unset nailup_url
restore_terminal || node_status=1

normalize_migration2_dry_run_capture "$entry_capture" "$node_status"
printf '%s\n' "$MIGRATION2_DRY_RUN_RESULT_LINE" >/dev/tty || exit 1
printf '%s\n' "$MIGRATION2_DRY_RUN_COMPLETION_MARKER" >/dev/tty || exit 1
exit "$MIGRATION2_DRY_RUN_RESULT_EXIT"
