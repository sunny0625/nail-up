import errno
import json
import os
import pty
import select
import signal
import shutil
import tempfile
import termios
import time
import unittest
from pathlib import Path


SUPPORT = Path(__file__).resolve().parent
REPOSITORY = SUPPORT.parents[2]
SUCCESS = "ADAPTER_RESULT ok:applied:20261229135531"
FAILURE = "ADAPTER_RESULT fail:starter-ca-preflight"
DATABASE_URL = "".join(
    (
        "postgresql",
        "://",
        "synthetic-user",
        ":",
        "synthetic-password-73",
        "@",
        "db.heedhjdqzkfdspaufagx.supabase.co:5432/postgres",
    )
)


FAKE_GIT = """#!/bin/sh
case "$1 $2" in
  "rev-parse --show-toplevel") /bin/pwd -P ;;
  "branch --show-current") printf '%s' "${TEST_BRANCH:-mac}" ;;
  *) exit 2 ;;
esac
"""

FAKE_NODE = """#!/bin/bash
set +x
if [ "$1" = "--version" ]; then
  printf '%s\\n' "${TEST_NODE_VERSION:-v26.0.0}"
  exit 0
fi
if [ "$1" = "-e" ]; then
  printf '%s' "${TEST_PACKAGE_NAME:-nail-up}"
  exit 0
fi
printf '%s\\n' "$*" > "$TEST_FIXTURE_DIR/argv"
IFS= read -r received || exit 90
printf '%s' "$received" > "$TEST_FIXTURE_DIR/stdin"
case "$*" in
  *cli-output-history.entry.mjs*)
    case "${TEST_NODE_MODE:-success}" in
      history-success) printf '%s\\n' 'ADAPTER_RESULT ok:history-matched:20261229135531' ;;
      history-failure) printf '%s\\n' 'ADAPTER_RESULT fail:output-withheld' ;;
      missing) : ;;
      malformed) printf '%s\\n' '{"ok":true,"outcome":"LISTED"' ;;
      extra) printf '%s\\n' 'ADAPTER_RESULT ok:history-matched:20261229135531' 'unexpected output' ;;
      stderr)
        printf '%s\\n' 'ADAPTER_RESULT ok:history-matched:20261229135531'
        printf '%s\\n' 'synthetic-stderr-canary' >&2
        ;;
      status)
        printf '%s\\n' 'ADAPTER_RESULT ok:history-matched:20261229135531'
        exit 7
        ;;
      *) exit 91 ;;
    esac
    exit
    ;;
esac
case "${TEST_NODE_MODE:-success}" in
  success) printf '%s\\n' 'ADAPTER_RESULT ok:applied:20261229135531' ;;
  failure) printf '%s\\n' 'ADAPTER_RESULT fail:starter-ca-preflight' ;;
  missing) : ;;
  malformed) printf '%s\\n' '{"ok":true,"outcome":"FINISHED"' ;;
  extra) printf '%s\\n' 'ADAPTER_RESULT ok:applied:20261229135531' 'unexpected output' ;;
  oversized) printf '%2048s' '' ;;
  stderr)
    printf '%s\\n' 'ADAPTER_RESULT ok:applied:20261229135531'
    printf '%s\\n' 'synthetic-stderr-canary' >&2
    ;;
  stdout-url)
    printf '%s://%s:%s@%s\\n' 'postgresql' 'synthetic-user' 'synthetic-password-73' 'host.invalid/postgres'
    ;;
  status)
    printf '%s\\n' 'ADAPTER_RESULT ok:applied:20261229135531'
    exit 7
    ;;
  *) exit 91 ;;
esac
"""


class ApplyTerminalWrapperTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="nailup-apply-wrapper-")
        self.root = Path(self.temporary.name) / "repo"
        self.bin = Path(self.temporary.name) / "bin"
        self.fixture_data = Path(self.temporary.name) / "fixture-data"
        self.bin.mkdir()
        self.fixture_data.mkdir()
        self._write_executable(self.bin / "git", FAKE_GIT)
        self._write_executable(self.bin / "node", FAKE_NODE)
        (self.root / "package.json").parent.mkdir(parents=True)
        (self.root / "package.json").write_text(
            json.dumps({"name": "nail-up"}), encoding="utf-8"
        )
        support = self.root / "tests/supabase/support"
        support.mkdir(parents=True)
        for name in (
            "cli-output-apply-terminal.sh",
            "cli-output-apply.entry.mjs",
            "cli-output-apply-result.sh",
            "cli-output-history-terminal.sh",
            "cli-output-history.entry.mjs",
            "cli-output-history-result.sh",
            "cli-output-starter-register.mjs",
            "cli-output-starter.ts",
            "cli-output-stdin.ts",
            "cli-output-adapter.ts",
            "cli-output-extractor.ts",
            "cli-output-capture.ts",
            "cli-ca-preflight.ts",
        ):
            shutil.copyfile(SUPPORT / name, support / name)
        fixtures = self.root / "tests/fixtures"
        fixtures.mkdir(parents=True)
        (fixtures / "approved-project-allowlist.ts").write_text(
            "export const testFixture = true;\n", encoding="utf-8"
        )
        (self.root / "subdirectory").mkdir()

    def tearDown(self):
        self.temporary.cleanup()

    @staticmethod
    def _write_executable(path, content):
        path.write_text(content, encoding="utf-8")
        path.chmod(0o700)

    def run_wrapper(
        self,
        mode="success",
        branch="mac",
        node_version="v26.0.0",
        package_name="nail-up",
        cwd=None,
        interrupt_at_url_prompt=False,
        remove_apply_entry=False,
        operation="apply",
        remove_history_entry=False,
    ):
        if remove_apply_entry:
            (self.root / "tests/supabase/support/cli-output-apply.entry.mjs").unlink()
        if remove_history_entry:
            (self.root / "tests/supabase/support/cli-output-history.entry.mjs").unlink()
        wrapper = f"cli-output-{operation}-terminal.sh"

        environment = {
            "PATH": f"{self.bin}:/usr/bin:/bin:/usr/sbin:/sbin",
            "TERM": "xterm",
            "TEST_BRANCH": branch,
            "TEST_NODE_VERSION": node_version,
            "TEST_PACKAGE_NAME": package_name,
            "TEST_NODE_MODE": mode,
            "TEST_FIXTURE_DIR": str(self.fixture_data),
        }

        pid, master = pty.fork()
        if pid == 0:
            try:
                os.chdir(cwd or self.root)
                os.execve(
                    "/bin/bash",
                    [
                        "bash",
                        "--noprofile",
                        "--norc",
                        str(self.root / "tests/supabase/support" / wrapper),
                    ],
                    environment,
                )
            except BaseException:
                os._exit(127)

        attributes = termios.tcgetattr(master)
        attributes[3] |= termios.ECHO
        termios.tcsetattr(master, termios.TCSANOW, attributes)

        output = bytearray()
        sent = set()
        prompts = [
            ("Echo-off test: type HIDDEN-CHECK", b"HIDDEN-CHECK\n"),
            ("type HIDDEN-OK", b"HIDDEN-OK\n"),
            ("Echo-on test: type RESTORE-CHECK", b"RESTORE-CHECK\n"),
            ("type RESTORE-OK", b"RESTORE-OK\n"),
            (
                "nail-up-dev Database_URL (hidden):",
                None if interrupt_at_url_prompt else DATABASE_URL.encode("ascii") + b"\n",
            ),
        ]
        deadline = time.monotonic() + 15
        exit_status = None

        while time.monotonic() < deadline:
            ready, _, _ = select.select([master], [], [], 0.1)
            if ready:
                try:
                    chunk = os.read(master, 8192)
                    if not chunk:
                        break
                    output.extend(chunk)
                except OSError as error:
                    if error.errno == errno.EIO:
                        break
                    raise

            visible = output.decode("utf-8", errors="replace")
            for prompt, response in prompts:
                if prompt in visible and prompt not in sent:
                    if response is None:
                        os.kill(pid, signal.SIGINT)
                    else:
                        os.write(master, response)
                    sent.add(prompt)

            waited, status = os.waitpid(pid, os.WNOHANG)
            if waited == pid:
                exit_status = os.waitstatus_to_exitcode(status)
                while True:
                    ready, _, _ = select.select([master], [], [], 0.05)
                    if not ready:
                        break
                    try:
                        chunk = os.read(master, 8192)
                        if not chunk:
                            break
                        output.extend(chunk)
                    except OSError as error:
                        if error.errno == errno.EIO:
                            break
                        raise
                break
        else:
            os.kill(pid, 9)
            os.waitpid(pid, 0)
            self.fail("wrapper did not finish within the test timeout")

        if exit_status is None:
            _, status = os.waitpid(pid, 0)
            exit_status = os.waitstatus_to_exitcode(status)

        terminal_after = termios.tcgetattr(master)
        os.close(master)
        return exit_status, output.decode("utf-8", errors="replace"), bool(
            terminal_after[3] & termios.ECHO
        ), sent

    def assert_result(self, output, result_line, completion_line):
        self.assertIn(result_line, output)
        self.assertIn(completion_line, output)
        self.assertNotIn(DATABASE_URL, output)
        self.assertNotIn("synthetic-password-73", output)

    def test_synthetic_success_uses_stdin_not_argv_and_prints_only_results(self):
        status, output, echo_restored, sent = self.run_wrapper()
        self.assertEqual(status, 0)
        self.assert_result(
            output,
            SUCCESS,
            "STARTER_COMPLETION node_exit=0 wrapper_exit=0",
        )
        self.assertEqual((self.fixture_data / "stdin").read_text(), DATABASE_URL)
        self.assertNotIn(DATABASE_URL, (self.fixture_data / "argv").read_text())
        self.assertTrue(echo_restored)
        self.assertIn("RESTORE-CHECK\r\n", output)
        self.assertEqual(output.count("HIDDEN-CHECK"), 2)

    def test_fixed_failure_and_node_failure_restore_echo(self):
        for mode, expected_status, node_exit in (("failure", 1, 0), ("status", 7, 7)):
            with self.subTest(mode=mode):
                status, output, echo_restored, _ = self.run_wrapper(mode=mode)
                self.assertEqual(status, expected_status)
                self.assertTrue(echo_restored)
                if mode == "failure":
                    self.assert_result(
                        output,
                        FAILURE,
                        f"STARTER_COMPLETION node_exit={node_exit} wrapper_exit=1",
                    )
                else:
                    self.assert_result(
                        output,
                        "ADAPTER_RESULT fail:starter-output",
                        f"STARTER_COMPLETION node_exit={node_exit} wrapper_exit={expected_status}",
                    )

    def test_missing_malformed_extra_stdout_and_stderr_fail_closed(self):
        for mode in ("missing", "malformed", "extra", "oversized", "stderr", "stdout-url"):
            with self.subTest(mode=mode):
                status, output, echo_restored, _ = self.run_wrapper(mode=mode)
                self.assertEqual(status, 1)
                self.assertTrue(echo_restored)
                self.assert_result(
                    output,
                    "ADAPTER_RESULT fail:starter-output",
                    "STARTER_COMPLETION node_exit=0 wrapper_exit=1",
                )
                self.assertNotIn("synthetic-stderr-canary", output)

    def test_prerequisite_failures_happen_before_input(self):
        cases = (
            {"branch": "other"},
            {"node_version": "v25.0.0"},
            {"package_name": "other-package"},
            {"remove_apply_entry": True},
            {"cwd": self.root / "subdirectory"},
        )
        for options in cases:
            with self.subTest(options=options):
                status, output, echo_restored, sent = self.run_wrapper(**options)
                self.assertEqual(status, 1)
                self.assertIn("ADAPTER_RESULT fail:starter-output", output)
                self.assertIn(
                    "STARTER_COMPLETION node_exit=1 wrapper_exit=1",
                    output,
                )
                self.assertFalse(any("nail-up-dev Database_URL" in item for item in sent))
                self.assertTrue(echo_restored)
                self.assertNotIn(DATABASE_URL, output)

    def test_interrupt_during_hidden_input_restores_terminal(self):
        status, output, echo_restored, sent = self.run_wrapper(
            interrupt_at_url_prompt=True
        )
        self.assertEqual(status, 130)
        self.assertTrue(echo_restored)
        self.assertIn("nail-up-dev Database_URL (hidden):", output)
        self.assertIn("ADAPTER_RESULT fail:starter-output", output)
        self.assertIn(
            "STARTER_COMPLETION node_exit=130 wrapper_exit=130",
            output,
        )
        self.assertNotIn(DATABASE_URL, output)

    def test_history_wrapper_success_uses_stdin_and_restores_echo(self):
        status, output, echo_restored, _ = self.run_wrapper(
            mode="history-success",
            operation="history",
        )
        self.assertEqual(status, 0)
        self.assertTrue(echo_restored)
        self.assert_result(
            output,
            "ADAPTER_RESULT ok:history-matched:20261229135531",
            "STARTER_COMPLETION node_exit=0 wrapper_exit=0",
        )
        self.assertEqual((self.fixture_data / "stdin").read_text(), DATABASE_URL)
        self.assertNotIn(DATABASE_URL, (self.fixture_data / "argv").read_text())

    def test_history_wrapper_failure_and_capture_errors_are_redacted(self):
        for mode, completion in (
            ("history-failure", "STARTER_COMPLETION node_exit=0 wrapper_exit=1"),
            ("missing", "STARTER_COMPLETION node_exit=0 wrapper_exit=1"),
            ("malformed", "STARTER_COMPLETION node_exit=0 wrapper_exit=1"),
            ("extra", "STARTER_COMPLETION node_exit=0 wrapper_exit=1"),
            ("stderr", "STARTER_COMPLETION node_exit=0 wrapper_exit=1"),
            ("status", "STARTER_COMPLETION node_exit=7 wrapper_exit=7"),
        ):
            with self.subTest(mode=mode):
                status, output, echo_restored, _ = self.run_wrapper(
                    mode=mode,
                    operation="history",
                )
                self.assertEqual(status, 1 if mode != "status" else 7)
                self.assertTrue(echo_restored)
                expected = (
                    "ADAPTER_RESULT fail:output-withheld"
                    if mode == "history-failure"
                    else "ADAPTER_RESULT fail:starter-output"
                )
                self.assert_result(output, expected, completion)
                self.assertNotIn("synthetic-stderr-canary", output)

    def test_history_wrapper_missing_entrypoint_fails_before_hidden_input(self):
        status, output, echo_restored, sent = self.run_wrapper(
            operation="history",
            remove_history_entry=True,
        )
        self.assertEqual(status, 1)
        self.assertTrue(echo_restored)
        self.assertIn("ADAPTER_RESULT fail:starter-output", output)
        self.assertIn("STARTER_COMPLETION node_exit=1 wrapper_exit=1", output)
        self.assertFalse(any("nail-up-dev Database_URL" in item for item in sent))
        self.assertNotIn(DATABASE_URL, output)


if __name__ == "__main__":
    unittest.main()
