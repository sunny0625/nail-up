HISTORY_STARTER_SAFE_SUCCESS_RE='^ADAPTER_RESULT ok:history-matched:20261229135531$'
HISTORY_STARTER_SAFE_FAILURE_RE='^ADAPTER_RESULT fail:(stdin-unreadable|envelope-oversize|envelope-shape|envelope-exit-code|envelope-base64|stream-utf8|capture-launch|capture-process|capture-stream|capture-abnormal-exit|capture-output-oversize|capture-unexpected|starter-platform|starter-target|target-url|target-config|target-scheme|target-host|target-port|target-database|target-credentials|target-query|target-sslmode|target-ca|starter-input|starter-runtime|starter-executable|starter-config|starter-ca-preflight|starter-migrations|starter-cleanup|starter-output|no-pending-migrations|unexpected|nonzero-exit|stdout-unrecognised|stderr-unrecognised|credential-pattern|size-exceeded|parse-error|output-withheld)$'
HISTORY_CAPTURE_END_MARKER=$'\034'
HISTORY_CAPTURE_STDERR_MARKER=$'\035'
HISTORY_CAPTURE_STDOUT_END_MARKER=$'\036'

normalize_history_starter_output() {
  local output="$1"
  local node_status="$2"
  local line="${output%%$'\n'*}"
  local single_line=false

  HISTORY_STARTER_RESULT_LINE="ADAPTER_RESULT fail:starter-output"
  HISTORY_STARTER_RESULT_EXIT=1

  if [[ "$output" == *$'\n' ]]; then
    line="${output%$'\n'}"
    if [[ "$line" != *$'\n'* ]]; then
      single_line=true
    fi
  fi

  if [[ "$node_status" =~ ^[0-9]+$ ]] &&
    [ "$node_status" -eq 0 ] &&
    [ "$single_line" = true ] &&
    [[ "$line" =~ $HISTORY_STARTER_SAFE_SUCCESS_RE ]]; then
    HISTORY_STARTER_RESULT_LINE="$line"
    HISTORY_STARTER_RESULT_EXIT=0
  elif [[ "$node_status" =~ ^[0-9]+$ ]] &&
    [ "$single_line" = true ] &&
    [[ "$line" =~ $HISTORY_STARTER_SAFE_FAILURE_RE ]]; then
    HISTORY_STARTER_RESULT_LINE="$line"
    if [ "$node_status" -eq 0 ]; then
      HISTORY_STARTER_RESULT_EXIT=1
    else
      HISTORY_STARTER_RESULT_EXIT="$node_status"
    fi
  elif [[ "$node_status" =~ ^[0-9]+$ ]] && [ "$node_status" -ne 0 ]; then
    HISTORY_STARTER_RESULT_EXIT="$node_status"
  fi

  HISTORY_STARTER_COMPLETION_MARKER="STARTER_COMPLETION node_exit=$node_status wrapper_exit=$HISTORY_STARTER_RESULT_EXIT"
}

normalize_history_capture() {
  local capture="$1"
  local node_status="$2"
  local LC_ALL=C
  local without_end without_stdout_end without_stderr output
  local end_count stdout_end_count stderr_count

  without_end="${capture//"$HISTORY_CAPTURE_END_MARKER"/}"
  without_stdout_end="${capture//"$HISTORY_CAPTURE_STDOUT_END_MARKER"/}"
  without_stderr="${capture//"$HISTORY_CAPTURE_STDERR_MARKER"/}"
  end_count=$((${#capture} - ${#without_end}))
  stdout_end_count=$((${#capture} - ${#without_stdout_end}))
  stderr_count=$((${#capture} - ${#without_stderr}))

  if [ "$end_count" -ne 1 ] || [ "$stdout_end_count" -ne 1 ] || [ "$stderr_count" -gt 1 ]; then
    normalize_history_starter_output "" "$node_status"
    return
  fi
  if [ "$stderr_count" -ne 0 ]; then
    normalize_history_starter_output "" "$node_status"
    return
  fi

  output="${capture//"$HISTORY_CAPTURE_END_MARKER"/}"
  output="${output//"$HISTORY_CAPTURE_STDOUT_END_MARKER"/}"
  normalize_history_starter_output "$output" "$node_status"
}
