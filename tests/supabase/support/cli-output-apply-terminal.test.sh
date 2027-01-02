#!/bin/bash
set -eu

bash tests/supabase/support/cli-output-apply-result.test.sh
python3 tests/supabase/support/cli-output-apply-terminal.test.py
