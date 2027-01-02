#!/bin/bash
set -u
set +o history
set +x

synthetic_value='synthetic-invalid-target'

transport_output=$(
  printf '%s\n' "$synthetic_value" |
    node -e 'const fs = require("node:fs"); const input = fs.readFileSync(0); if (!fs.fstatSync(0).isFIFO() || input.toString("utf8") !== "synthetic-invalid-target\n") process.exit(41); process.stdout.write("PIPE_NEWLINE_OK\n");'
)
if [ "$?" -ne 0 ] || [ "$transport_output" != "PIPE_NEWLINE_OK" ]; then
  printf '%s\n' 'stdin pipe transport test failed' >&2
  exit 1
fi

set +e
entry_output=$(
  printf '%s\n' "$synthetic_value" |
    node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-strip-types \
      tests/supabase/support/cli-output-starter.entry.mjs 2>&1
)
entry_status=$?
set -e

entry_line=${entry_output%%$'\n'*}
if [ "$entry_status" -ne 1 ]; then
  printf '%s\n' 'stdin entrypoint failure-status test failed' >&2
  exit 1
fi
case "$entry_line" in
  "ADAPTER_RESULT fail:target-url") ;;
  *)
    printf '%s\n' 'stdin entrypoint safe-result test failed' >&2
    exit 1
    ;;
esac
case "$entry_output" in
  *"$synthetic_value"*)
    printf '%s\n' 'stdin entrypoint redaction test failed' >&2
    exit 1
    ;;
esac

unset synthetic_value transport_output entry_output entry_status
printf '%s\n' 'stdin pipe transport tests passed'
