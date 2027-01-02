MIGRATION2_HISTORY_SAFE_SUCCESS_RE='^ADAPTER_RESULT ok:history-matched:20270101131605$'
MIGRATION2_HISTORY_SAFE_FAILURE_RE='^ADAPTER_RESULT fail:(starter-output|starter-migrations|output-withheld|nonzero-exit|stdout-unrecognised|stderr-unrecognised|credential-pattern|size-exceeded|parse-error|target-host|target-port|target-database|target-sslmode|target-ca|starter-ca-preflight|starter-runtime|capture-unexpected|capture-output-oversize)$'
MIGRATION2_HISTORY_CAPTURE_END_MARKER=$'\034'
MIGRATION2_HISTORY_CAPTURE_STDERR_MARKER=$'\035'
MIGRATION2_HISTORY_CAPTURE_STDOUT_END_MARKER=$'\036'

normalize_migration2_history_starter_output() {
  local output="$1"
  local node_status="$2"
  local line="$output"
  local single_line=false
  MIGRATION2_HISTORY_RESULT_LINE="ADAPTER_RESULT fail:starter-output"
  MIGRATION2_HISTORY_RESULT_EXIT=1
  if [[ "$output" == *$'\n' ]]; then
    line="${output%$'\n'}"
    if [[ "$line" != *$'\n'* ]]; then
      single_line=true
    fi
  elif [[ "$output" != *$'\n'* ]]; then
    single_line=true
  fi
  if [[ "$node_status" =~ ^[0-9]+$ ]] && [ "$node_status" -eq 0 ] &&
    [ "$single_line" = true ] &&
    [[ "$line" =~ $MIGRATION2_HISTORY_SAFE_SUCCESS_RE ]]; then
    MIGRATION2_HISTORY_RESULT_LINE="$line"
    MIGRATION2_HISTORY_RESULT_EXIT=0
  elif [ "$single_line" = true ] &&
    [[ "$line" =~ $MIGRATION2_HISTORY_SAFE_FAILURE_RE ]] &&
    [[ "$node_status" =~ ^[0-9]+$ ]]; then
    MIGRATION2_HISTORY_RESULT_LINE="$line"
    MIGRATION2_HISTORY_RESULT_EXIT=1
  fi
  MIGRATION2_HISTORY_COMPLETION_MARKER="STARTER_COMPLETION node_exit=$node_status wrapper_exit=$MIGRATION2_HISTORY_RESULT_EXIT"
}

normalize_migration2_history_capture() {
  local capture="$1"
  local node_status="$2"
  local LC_ALL=C
  local without_end="${capture//"$MIGRATION2_HISTORY_CAPTURE_END_MARKER"/}"
  local without_stdout="${capture//"$MIGRATION2_HISTORY_CAPTURE_STDOUT_END_MARKER"/}"
  local without_stderr="${capture//"$MIGRATION2_HISTORY_CAPTURE_STDERR_MARKER"/}"
  local end_count=$((${#capture} - ${#without_end}))
  local stdout_count=$((${#capture} - ${#without_stdout}))
  local stderr_count=$((${#capture} - ${#without_stderr}))
  if [ "$end_count" -ne 1 ] || [ "$stdout_count" -ne 1 ] || [ "$stderr_count" -ne 0 ]; then
    normalize_migration2_history_starter_output "" "$node_status"
    return
  fi
  local output="${capture//"$MIGRATION2_HISTORY_CAPTURE_END_MARKER"/}"
  output="${output//"$MIGRATION2_HISTORY_CAPTURE_STDOUT_END_MARKER"/}"
  normalize_migration2_history_starter_output "$output" "$node_status"
}
