# vim:set expandtab shiftwidth=4 filetype=python:
# SPDX-License-Identifier: (0BSD OR CC0-1.0)

#
#
# ~chewygumxx/dotfiles.git
# ::: :/src/dotfiles/process.py
#
#

"""Running commands for the tools.

Every command runs as a list of arguments, never through a shell. One that
may reach a remote runs with no prompt and a time limit, in a process group
of its own that is stopped whole when the limit runs out, as timeout(1)
stops one. Every command inherits the locks this process holds, as a
command run under flock(1) inherits that lock, so that one still running
when this process is killed keeps what it works on locked until it ends.
"""

import contextlib
import fcntl
import os
import signal
import subprocess
import sys
import time
from collections.abc import Generator, Sequence
from pathlib import Path
from typing import Literal, NoReturn

type Result = subprocess.CompletedProcess[str]
type Mode = Literal["shared", "exclusive"]

# Seconds a command that may reach a remote is given, which a tool may
# change before it runs one.
REMOTE_TIMEOUT: float = 300

# The variables that point Git at a repository other than the one `-C`
# names, which a Git hook or alias that runs a tool may have set. They are
# dropped from the environment of every command, so that none acts on the
# caller's repository instead of the one it names.
REPOSITORY_VARIABLES = frozenset(
    {
        "GIT_ALTERNATE_OBJECT_DIRECTORIES",
        "GIT_COMMON_DIR",
        "GIT_DIR",
        "GIT_INDEX_FILE",
        "GIT_NAMESPACE",
        "GIT_OBJECT_DIRECTORY",
        "GIT_WORK_TREE",
    }
)
ENVIRONMENT = {
    name: value
    for name, value in os.environ.items()
    if name not in REPOSITORY_VARIABLES
}

# The lock files this process holds, by descriptor, which every command it
# runs inherits.
held: list[int] = []

# Whether to show each command on standard error before it runs, as
# --verbose asks.
trace: bool = False


def warn(prog: str, message: str) -> None:
    """Report a problem on standard error, prefixed with the tool's name."""
    print(f"{prog}: {message}", file=sys.stderr, flush=True)


def run(
    argv: Sequence[str | Path],
    *,
    capture: bool = False,
    quiet: bool = False,
    hold_errors: bool = False,
    env: dict[str, str] | None = None,
    timeout: float | None = None,
) -> Result:
    """Run a command, returning its status and, with `capture`, its
    standard output. `quiet` discards its standard error, and `hold_errors`
    returns it instead, for the caller to report or not.

    With a `timeout`, the command runs in a process group of its own, with
    no standard input, and the whole group is stopped once it runs out of
    time, as timeout(1) stops it: the status is then 124. A command killed
    by a signal has the status a shell would give it."""
    args = [os.fspath(arg) for arg in argv]
    if trace:
        print(f"+ {' '.join(args)}", file=sys.stderr, flush=True)
    errors = (
        subprocess.DEVNULL
        if quiet
        else subprocess.PIPE
        if hold_errors
        else None
    )
    with subprocess.Popen(
        args,
        stdin=subprocess.DEVNULL if timeout is not None else None,
        stdout=subprocess.PIPE if capture else None,
        stderr=errors,
        env=ENVIRONMENT if env is None else env,
        encoding="utf-8",
        errors="surrogateescape",
        pass_fds=tuple(held),
        process_group=0 if timeout is not None else None,
    ) as process:
        try:
            out, err = process.communicate(timeout=timeout)
        except subprocess.TimeoutExpired:
            stop(process, group=True)
            message = f"gave up after {timeout} seconds: {' '.join(args)}\n"
            if not hold_errors:
                sys.stderr.write(message)
            held_back = message if hold_errors else ""
            return subprocess.CompletedProcess(args, 124, "", held_back)
        except BaseException:
            # Interrupted, or terminated: see `exit_on_signals`.
            stop(process, group=timeout is not None)
            raise
    status = process.returncode
    if status < 0:
        status = 128 - status
    return subprocess.CompletedProcess(args, status, out or "", err or "")


def running(process: subprocess.Popen[str], *, group: bool) -> bool:
    """Whether a command is still running, or with `group` anything in its
    process group is, the command's exit aside: a descendant that ignores
    SIGTERM can outlive it, holding an inherited lock."""
    process.poll()
    if not group:
        return process.returncode is None
    try:
        os.killpg(process.pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def stop(process: subprocess.Popen[str], *, group: bool) -> None:
    """End a command that is still running, and with `group` everything in
    its process group: politely, then, after five seconds, not."""
    for sig in (signal.SIGTERM, signal.SIGKILL):
        if not running(process, group=group):
            return
        with contextlib.suppress(ProcessLookupError):
            if group:
                os.killpg(process.pid, sig)
            else:
                process.send_signal(sig)
        deadline = time.monotonic() + 5
        while running(process, group=group) and time.monotonic() < deadline:
            time.sleep(0.05)


def git(
    *args: str | Path,
    repo: str | Path | None = None,
    capture: bool = False,
    quiet: bool = False,
) -> Result:
    """Run a Git command that reaches no remote, in `repo` if given."""
    where = [] if repo is None else ["-C", repo]
    return run(["git", *where, *args], capture=capture, quiet=quiet)


def output(*args: str | Path, repo: str | Path | None = None) -> str | None:
    """The standard output of a Git command that reaches no remote, without
    its final newlines, or None if it fails. Its errors are discarded."""
    result = git(*args, repo=repo, capture=True, quiet=True)
    return result.stdout.rstrip("\n") if result.returncode == 0 else None


def succeeds(*args: str | Path, repo: str | Path | None = None) -> bool:
    """Whether a Git command that reaches no remote succeeds, run with its
    output discarded."""
    return git(*args, repo=repo, capture=True, quiet=True).returncode == 0


def remote(repo: Path, *args: str, hold_errors: bool = False) -> Result:
    """Run a Git command in `repo` that may reach a remote, returning its
    standard output. It never prompts: no terminal prompt for a credential,
    and SSH in batch mode, so a key that is not in the agent fails at once.
    A remote that does not answer fails after ConnectTimeout, and anything
    else after REMOTE_TIMEOUT seconds. An SSH command the user has set, in
    the environment or as core.sshCommand, is kept, with the options
    appended. `hold_errors` returns its standard error, as `run` does."""
    ssh = (
        ENVIRONMENT.get("GIT_SSH_COMMAND")
        or output("config", "--get", "core.sshCommand", repo=repo)
        or "ssh"
    )
    env = ENVIRONMENT | {
        "GIT_TERMINAL_PROMPT": "0",
        "GIT_SSH_COMMAND": f"{ssh} -o BatchMode=yes -o ConnectTimeout=10",
    }
    return run(
        ["git", "-C", repo, *args],
        capture=True,
        hold_errors=hold_errors,
        env=env,
        timeout=REMOTE_TIMEOUT,
    )


class LockTimeout(Exception):
    """A lock that could not be had in time."""


@contextlib.contextmanager
def locked(
    path: Path, mode: Mode = "exclusive", timeout: float = 300
) -> Generator[None]:
    """Hold the lock file at `path`, `exclusive` to change what it guards
    or `shared` to read it, for the body of a `with`. Raises LockTimeout if
    it cannot be had in `timeout` seconds, and OSError if the file cannot be
    opened. The lock file is never removed: another process may be waiting
    on it."""
    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor = os.open(path, os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o666)
    try:
        operation = fcntl.LOCK_SH if mode == "shared" else fcntl.LOCK_EX
        deadline = time.monotonic() + timeout
        while True:
            try:
                fcntl.flock(descriptor, operation | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                if time.monotonic() >= deadline:
                    raise LockTimeout(path) from None
                time.sleep(0.05)
        held.append(descriptor)
        try:
            yield
        finally:
            held.remove(descriptor)
    finally:
        # Closing the last descriptor of the lock file releases the lock.
        os.close(descriptor)


def exit_on_signals() -> None:
    """Have a request to stop, by SIGTERM, SIGHUP or SIGINT, unwind as an
    exit does, so that a command running is stopped and every lock released
    on the way out, with the status a shell would give the signal."""

    def terminate(signum: int, _frame: object) -> NoReturn:
        sys.exit(128 + signum)

    for sig in (signal.SIGTERM, signal.SIGHUP, signal.SIGINT):
        signal.signal(sig, terminate)
