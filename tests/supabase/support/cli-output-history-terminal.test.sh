#!/bin/bash
set -eu

bash tests/supabase/support/cli-output-history-result.test.sh
python3 tests/supabase/support/cli-output-apply-terminal.test.py
python3 tests/supabase/support/cli-output-migration2-terminal.test.py
