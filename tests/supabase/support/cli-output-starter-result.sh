STARTER_SAFE_SUCCESS_RE='^ADAPTER_RESULT ok:dry-run-pending:20261229135531$'
STARTER_SAFE_FAILURE_RE='^ADAPTER_RESULT fail:(stdin-unreadable|envelope-oversize|envelope-shape|envelope-exit-code|envelope-base64|stream-utf8|capture-launch|capture-process|capture-stream|capture-abnormal-exit|capture-output-oversize|capture-unexpected|starter-platform|starter-target|target-url|target-config|target-scheme|target-host|target-port|target-database|target-credentials|target-query|target-sslmode|target-ca|starter-input|starter-runtime|starter-executable|starter-config|starter-ca-preflight|starter-migrations|starter-cleanup|starter-output|no-pending-migrations|unexpected|nonzero-exit|stdout-unrecognised|stderr-unrecognised|credential-pattern|size-exceeded|parse-error|output-withheld)$'

normalize_starter_output() {
  local output="$1"
  local node_status="$2"
  local line="${output%%$'\n'*}"
  local single_line=false

  STARTER_RESULT_LINE="ADAPTER_RESULT fail:starter-output"
  STARTER_RESULT_EXIT=1

  if [[ "$output" == *$'\n' ]]; then
    line="${output%$'\n'}"
    if [[ "$line" != *$'\n'* ]]; then
      single_line=true
    fi
  fi

  if [[ "$node_status" =~ ^[0-9]+$ ]] &&
    [ "$node_status" -eq 0 ] &&
    [ "$single_line" = true ] &&
    [[ "$line" =~ $STARTER_SAFE_SUCCESS_RE ]]; then
    STARTER_RESULT_LINE="$line"
    STARTER_RESULT_EXIT=0
  elif [[ "$node_status" =~ ^[0-9]+$ ]] &&
    [ "$single_line" = true ] &&
    [[ "$line" =~ $STARTER_SAFE_FAILURE_RE ]]; then
    STARTER_RESULT_LINE="$line"
    if [ "$node_status" -eq 0 ]; then
      STARTER_RESULT_EXIT=1
    else
      STARTER_RESULT_EXIT="$node_status"
    fi
  elif [[ "$node_status" =~ ^[0-9]+$ ]] && [ "$node_status" -ne 0 ]; then
    STARTER_RESULT_EXIT="$node_status"
  fi

  STARTER_COMPLETION_MARKER="STARTER_COMPLETION node_exit=$node_status wrapper_exit=$STARTER_RESULT_EXIT"
}
