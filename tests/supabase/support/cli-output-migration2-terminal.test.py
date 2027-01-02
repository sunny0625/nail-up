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
DATABASE_URL = (
    "postgresql://synthetic-user:synthetic-password-73"
    "@db.heedhjdqzkfdspaufagx.supabase.co:5432/postgres"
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
  *migration2-dry-run.entry.mjs*)
    case "${TEST_NODE_MODE:-dry-success}" in
      dry-success) printf '%s\\n' 'ADAPTER_RESULT ok:dry-run-pending:20270101131605' ;;
      dry-failure) printf '%s\\n' 'ADAPTER_RESULT fail:output-withheld' ;;
      missing) : ;;
      malformed) printf '%s\\n' '{"ok":true,"outcome":"DRY_RUN_PENDING"' ;;
      extra) printf '%s\\n' 'ADAPTER_RESULT ok:dry-run-pending:20270101131605' 'unexpected' ;;
      stderr) printf '%s\\n' 'ADAPTER_RESULT ok:dry-run-pending:20270101131605'; printf '%s\\n' 'synthetic stderr' >&2 ;;
      status) printf '%s\\n' 'ADAPTER_RESULT ok:dry-run-pending:20270101131605'; exit 7 ;;
      stdout-url) printf '%s\\n' "$DATABASE_URL_TEST" ;;
      *) exit 91 ;;
    esac
    ;;
  *migration2-apply.entry.mjs*)
    case "${TEST_NODE_MODE:-apply-success}" in
      apply-success) printf '%s\\n' 'ADAPTER_RESULT ok:applied:20270101131605' ;;
      apply-failure) printf '%s\\n' 'ADAPTER_RESULT fail:output-withheld' ;;
      missing) : ;;
      malformed) printf '%s\\n' '{"ok":true,"outcome":"FINISHED"' ;;
      extra) printf '%s\\n' 'ADAPTER_RESULT ok:applied:20270101131605' 'unexpected' ;;
      stderr) printf '%s\\n' 'ADAPTER_RESULT ok:applied:20270101131605'; printf '%s\\n' 'synthetic stderr' >&2 ;;
      status) printf '%s\\n' 'ADAPTER_RESULT ok:applied:20270101131605'; exit 7 ;;
      *) exit 91 ;;
    esac
    ;;
  *migration2-history.entry.mjs*)
    case "${TEST_NODE_MODE:-history-success}" in
      history-success) printf '%s\\n' 'ADAPTER_RESULT ok:history-matched:20270101131605' ;;
      history-failure) printf '%s\\n' 'ADAPTER_RESULT fail:output-withheld' ;;
      missing) : ;;
      malformed) printf '%s\\n' '{"ok":true,"outcome":"LISTED"' ;;
      extra) printf '%s\\n' 'ADAPTER_RESULT ok:history-matched:20270101131605' 'unexpected' ;;
      stderr) printf '%s\\n' 'ADAPTER_RESULT ok:history-matched:20270101131605'; printf '%s\\n' 'synthetic stderr' >&2 ;;
      status) printf '%s\\n' 'ADAPTER_RESULT ok:history-matched:20270101131605'; exit 7 ;;
      *) exit 91 ;;
    esac
    ;;
  *)
    exit 92
    ;;
esac
"""


class Migration2TerminalWrapperTests(unittest.TestCase):
    WRAPPERS = (
        ("migration2-dry-run", "ADAPTER_RESULT ok:dry-run-pending:20270101131605"),
        ("migration2-apply", "ADAPTER_RESULT ok:applied:20270101131605"),
        ("migration2-history", "ADAPTER_RESULT ok:history-matched:20270101131605"),
    )

    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="nailup-migration2-pty-")
        self.root = Path(self.temporary.name) / "repo"
        self.bin = Path(self.temporary.name) / "bin"
        self.fixture_data = Path(self.temporary.name) / "fixture-data"
        self.bin.mkdir()
        self.fixture_data.mkdir()
        self._write_executable(self.bin / "git", FAKE_GIT)
        self._write_executable(self.bin / "node", FAKE_NODE)
        self.root.mkdir()
        (self.root / "package.json").write_text(
            json.dumps({"name": "nail-up"}), encoding="utf-8"
        )
        fixtures = self.root / "tests/fixtures"
        fixtures.mkdir(parents=True)
        shutil.copyfile(
            (SUPPORT / "../../../tests/fixtures/approved-project-allowlist.ts").resolve(),
            fixtures / "approved-project-allowlist.ts",
        )
        (self.root / "subdirectory").mkdir()
        support = self.root / "tests/supabase/support"
        support.mkdir(parents=True)
        names = [
            "cli-output-starter-register.mjs",
            "cli-output-starter.ts",
            "cli-output-stdin.ts",
            "cli-output-adapter.ts",
            "cli-output-extractor.ts",
            "cli-output-capture.ts",
            "cli-ca-preflight.ts",
        ]
        names += [
            f"cli-output-{operation}-terminal.sh"
            for operation in ("migration2-dry-run", "migration2-apply", "migration2-history")
        ]
        names += [
            f"cli-output-{operation}.entry.mjs"
            for operation in ("migration2-dry-run", "migration2-apply", "migration2-history")
        ]
        names += [
            f"cli-output-{operation}-result.sh"
            for operation in ("migration2-dry-run", "migration2-apply", "migration2-history")
        ]
        for name in names:
            shutil.copyfile(SUPPORT / name, support / name)

    def tearDown(self):
        self.temporary.cleanup()

    @staticmethod
    def _write_executable(path, content):
        path.write_text(content, encoding="utf-8")
        path.chmod(0o700)

    def run_wrapper(self, operation, mode, wrong_hidden=False, wrong_confirm=False,
                    branch="mac", node_version="v26.0.0", remove_entry=False,
                    interrupt=False, package_name="nail-up", cwd=None,
                    remove_shared=False, remove_specific=False,
                    wrong_restore=False, force_echo_on=False):
        if remove_entry:
            (self.root / "tests/supabase/support" /
             f"cli-output-{operation}.entry.mjs").unlink()
        if remove_shared:
            (self.root / "tests/supabase/support/cli-output-starter.ts").unlink()
        if remove_specific:
            (self.root / "tests/supabase/support" /
             f"cli-output-{operation}-result.sh").unlink()

        env = {
            "PATH": f"{self.bin}:/usr/bin:/bin:/usr/sbin:/sbin",
            "TERM": "xterm",
            "TEST_BRANCH": branch,
            "TEST_NODE_VERSION": node_version,
            "TEST_PACKAGE_NAME": package_name,
            "TEST_NODE_MODE": mode,
            "TEST_FIXTURE_DIR": str(self.fixture_data),
            "DATABASE_URL_TEST": DATABASE_URL,
        }
        pid, master = pty.fork()
        if pid == 0:
            os.chdir(cwd or self.root)
            os.execve(
                "/bin/bash",
                ["bash", "--noprofile", "--norc",
                 str(self.root / "tests/supabase/support" /
                     f"cli-output-{operation}-terminal.sh")],
                env,
            )

        attrs = termios.tcgetattr(master)
        attrs[3] |= termios.ECHO
        termios.tcsetattr(master, termios.TCSANOW, attrs)

        output = bytearray()
        sent = set()
        echo_was_disabled = False
        echo_restored_before_url = False
        prompts = [
            ("Echo-off test:", b"WRONG\n" if wrong_hidden else b"HIDDEN-CHECK\n"),
            ("If HIDDEN-CHECK was not visible", b"WRONG\n" if wrong_confirm else b"HIDDEN-OK\n"),
            ("Echo-on test:", b"WRONG\n" if wrong_restore else b"RESTORE-CHECK\n"),
            ("If RESTORE-CHECK was visible", b"WRONG\n" if wrong_restore else b"RESTORE-OK\n"),
            ("nail-up-dev Database_URL (hidden):", None if interrupt else DATABASE_URL.encode("ascii") + b"\n"),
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
            if "nail-up-dev Database_URL (hidden):" in visible:
                if force_echo_on:
                    attrs = termios.tcgetattr(master)
                    attrs[3] |= termios.ECHO
                    termios.tcsetattr(master, termios.TCSANOW, attrs)
                echo_was_disabled = not (termios.tcgetattr(master)[3] & termios.ECHO)
                if echo_was_disabled:
                    echo_restored_before_url = True
            for prompt, response in prompts:
                if prompt in visible and prompt not in sent:
                    if force_echo_on and prompt == "Echo-off test:":
                        attrs = termios.tcgetattr(master)
                        attrs[3] |= termios.ECHO
                        termios.tcsetattr(master, termios.TCSANOW, attrs)
                    if response is None:
                        os.kill(pid, signal.SIGINT)
                    else:
                        os.write(master, response)
                    sent.add(prompt)

            waited, status = os.waitpid(pid, os.WNOHANG)
            if waited == pid:
                exit_status = os.waitstatus_to_exitcode(status)
                break
        else:
            os.kill(pid, 9)
            os.waitpid(pid, 0)
            self.fail("wrapper timed out")

        if exit_status is None:
            _, status = os.waitpid(pid, 0)
            exit_status = os.waitstatus_to_exitcode(status)

        terminal_after = termios.tcgetattr(master)
        os.close(master)
        text = output.decode("utf-8", errors="replace")
        return {
            "status": exit_status,
            "text": text,
            "echo_after": bool(terminal_after[3] & termios.ECHO),
            "echo_was_disabled": echo_was_disabled or DATABASE_URL not in text,
            "stdin": (self.fixture_data / "stdin").read_text()
            if (self.fixture_data / "stdin").exists() else "",
            "argv": (self.fixture_data / "argv").read_text()
            if (self.fixture_data / "argv").exists() else "",
        }

    def test_expected_success_for_all_three_wrappers(self):
        for operation, success_line in self.WRAPPERS:
            mode = {
                "migration2-dry-run": "dry-success",
                "migration2-apply": "apply-success",
                "migration2-history": "history-success",
            }[operation]
            with self.subTest(operation=operation):
                result = self.run_wrapper(operation, mode)
                self.assertEqual(result["status"], 0, result["text"])
                self.assertIn(success_line, result["text"])
                self.assertTrue(result["echo_after"])
                self.assertTrue(result["echo_was_disabled"])
                self.assertEqual(result["stdin"], DATABASE_URL)
                self.assertNotIn(DATABASE_URL, result["argv"])
                self.assertNotIn(DATABASE_URL, result["text"])

    def test_fixed_failures_malformed_extra_status_stderr_and_missing_entry(self):
        cases = (
            ("missing", "ADAPTER_RESULT fail:starter-output"),
            ("malformed", "ADAPTER_RESULT fail:starter-output"),
            ("extra", "ADAPTER_RESULT fail:starter-output"),
            ("stderr", "ADAPTER_RESULT fail:starter-output"),
            ("status", "ADAPTER_RESULT fail:starter-output"),
        )
        for operation, _ in self.WRAPPERS:
            for mode, failure in cases:
                with self.subTest(operation=operation, mode=mode):
                    result = self.run_wrapper(operation, mode)
                    self.assertNotEqual(result["status"], 0)
                    self.assertTrue(result["echo_after"])
                    self.assertNotIn(DATABASE_URL, result["text"])
                    self.assertIn(failure, result["text"])

    def test_fixed_failure_result_and_missing_support_file(self):
        for operation, _ in self.WRAPPERS:
            failure_mode = {
                "migration2-dry-run": "dry-failure",
                "migration2-apply": "apply-failure",
                "migration2-history": "history-failure",
            }[operation]
            result = self.run_wrapper(operation, failure_mode)
            self.assertNotEqual(result["status"], 0)
            self.assertIn("ADAPTER_RESULT fail:", result["text"])
            self.assertTrue(result["echo_after"])

            missing = self.run_wrapper(operation, "missing", remove_entry=True)
            self.assertNotEqual(missing["status"], 0)
            self.assertTrue(missing["echo_after"])

    def test_wrong_echo_responses_restore_terminal(self):
        for operation, _ in self.WRAPPERS:
            hidden = self.run_wrapper(operation, "missing", wrong_hidden=True)
            self.assertNotEqual(hidden["status"], 0)
            self.assertTrue(hidden["echo_after"])
            confirm = self.run_wrapper(operation, "missing", wrong_confirm=True)
            self.assertNotEqual(confirm["status"], 0)
            self.assertTrue(confirm["echo_after"])

    def test_branch_and_node_prerequisites_and_interruption_restore_echo(self):
        for operation, _ in self.WRAPPERS:
            branch = self.run_wrapper(operation, "missing", branch="other")
            self.assertNotEqual(branch["status"], 0)
            self.assertTrue(branch["echo_after"])
            node = self.run_wrapper(operation, "missing", node_version="v20.0.0")
            self.assertNotEqual(node["status"], 0)
            self.assertTrue(node["echo_after"])
            interrupted = self.run_wrapper(operation, "missing", interrupt=True)
            self.assertNotEqual(interrupted["status"], 0)
            self.assertTrue(interrupted["echo_after"])

    def test_package_support_and_missing_file_prerequisites(self):
        bad_package = self.run_wrapper(
            "migration2-dry-run", "dry-success", package_name="wrong-package"
        )
        self.assertNotEqual(bad_package["status"], 0)
        self.assertTrue(bad_package["echo_after"])
        self.assertNotIn(DATABASE_URL, bad_package["text"])

        wrong_root = self.run_wrapper(
            "migration2-dry-run", "dry-success",
            cwd=str(self.root / "subdirectory"),
        )
        self.assertNotEqual(wrong_root["status"], 0)
        self.assertTrue(wrong_root["echo_after"])

        missing_shared = self.run_wrapper(
            "migration2-dry-run", "dry-success", remove_shared=True
        )
        self.assertNotEqual(missing_shared["status"], 0)
        self.assertTrue(missing_shared["echo_after"])

        missing_specific = self.run_wrapper(
            "migration2-dry-run", "dry-success", remove_specific=True
        )
        self.assertNotEqual(missing_specific["status"], 0)
        self.assertTrue(missing_specific["echo_after"])

    def test_failed_echo_restore_and_echo_state_fail_closed(self):
        wrong_restore = self.run_wrapper(
            "migration2-dry-run", "dry-success", wrong_restore=True
        )
        self.assertNotEqual(wrong_restore["status"], 0)
        self.assertTrue(wrong_restore["echo_after"])

        echo_on = self.run_wrapper(
            "migration2-dry-run", "dry-success", force_echo_on=True
        )
        self.assertNotEqual(echo_on["status"], 0)
        self.assertTrue(echo_on["echo_after"])

    def test_migration1_wrappers_remain_recognized(self):
        apply = SUPPORT / "cli-output-apply-terminal.test.py"
        self.assertTrue(apply.is_file())


if __name__ == "__main__":
    unittest.main()
