# vim:set expandtab shiftwidth=4 filetype=python:
# SPDX-License-Identifier: GPL-3.0-only

#
#
# ~chewygumxx/dotfiles.git
# ::: :/python/src/dotfiles/git_mirror.py
#
#

#
# git-mirror: a cache of bare Git repositories that supplies objects to new
# clones and to vendored sources, so the same repository is not downloaded
# again and again. Git runs it as `git mirror`, as it is on PATH. See
# docs/spec/2026-12-26_git-mirror-cache-design.md in the dotfiles source.
#
# The cache is never a dependency. A clone made with its help owns every
# object it needs, nothing links back into the cache, and deleting the cache,
# or any mirror in it, at any time costs only bandwidth. Every failure of the
# cache is a warning; a consumer then proceeds exactly as it would without it.
#
# Layout, under ${XDG_CACHE_HOME:-$HOME/.cache}/git/mirror/:
#
#   CACHEDIR.TAG                   so backup tools skip the tree
#   <host>/<path>.git/             one bare mirror per repository
#   .locks/<host>/<path>.lock      its flock(2) lock file, never deleted
#
# <host>/<path> is the repository's identity: every spelling of its address
# (SSH or HTTPS, with or without `.git`, a user, a port or capitals) gives the
# same one. Four hosts are provided for: github.com, gist.github.com,
# gitlab.com and codeberg.org. Any other address gets no mirror.
#
# A mirror has one of two profiles, kept as `mirror.profile` in its config:
#
#   full     all branches and tags, full history; refreshed by `refresh`.
#            For one's own repositories.
#   pinned   only the release tags ever asked for, each at depth 1. For the
#            DevTool repositories that vendir vendors. A request for a tag
#            already held makes no connection; `refresh` brings forward a
#            tag that upstream has moved, as a floating `v5` moves.
#
# The commands and the exit status are set out in USAGE, below, which
# `git mirror help` prints.
#
# Every network fetch goes over SSH, never prompts, and gives up after a
# time limit: see `net` below.
#
# It is the `git-mirror` command of this repository's `dotfiles` package,
# which uv installs into ~/.local/bin as a tool of its own. It runs every
# command as a list of arguments, never through a shell.
#

import contextlib
import fcntl
import os
import re
import shutil
import signal
import subprocess
import sys
import time
from collections.abc import Callable, Iterable, Sequence
from pathlib import Path
from types import FrameType
from typing import Literal, NoReturn

USAGE = """\
Commands:

  git mirror path <url>
      Print the path the mirror of <url> has, or would have.
  git mirror fetch [--pinned] <url> [<tag>...]
      Create the mirror if it is missing (as `pinned` with --pinned, else
      `full`), make sure it holds each <tag>, and print its path. A `full`
      mirror is refreshed unless every <tag> named is already in it.
  git mirror clone <url> [<dir>] [<git-clone-option>...]
      Fetch into the mirror, best effort, then `git clone` <url> borrowing
      the mirror's objects and copying them in (--dissociate).
  git mirror absorb <dir>
      Seed the mirror of a local clone's origin with what the clone records
      of that remote, without the network: never its local branches.
  git mirror refresh
      Fetch every `full` mirror, and every tag that upstream has moved in
      a `pinned` one. Run daily by git-mirror.service.
  git mirror evict [--dry-run]
      Remove each mirror, and each `pinned` tag, unused for 90 days, but
      only once upstream is confirmed to still have what it holds.

Exit status: 0 on success, 1 on a failure (reported on standard error),
2 on a usage error.
"""

# ---------------
# Configuration
# ---------------

# The cache's root. Only this script needs to know it; anything else asks
# `git mirror path`.
ROOT = (
    Path(os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache")
    / "git"
    / "mirror"
)

# Days without use after which `evict` considers a mirror or a tag.
MAX_AGE_DAYS = 90

# Seconds a network operation may take, GIT_MIRROR_TIMEOUT to change it,
# and seconds to wait for another process's lock on a mirror before giving
# up on it.
NET_TIMEOUT = int(os.environ.get("GIT_MIRROR_TIMEOUT") or 300)
LOCK_TIMEOUT = 300

# Now, as a Unix time, for the use records and for eviction.
NOW = int(time.time())

# The two profiles, and the two ways to hold a mirror's lock.
type Profile = Literal["full", "pinned"]
type Mode = Literal["shared", "exclusive"]

# ---------
# Messages
# ---------


def warn(message: str) -> None:
    """Report a problem on standard error, prefixed with the command's name,
    and carry on."""
    print(f"git-mirror: {message}", file=sys.stderr, flush=True)


def say(message: str) -> None:
    """Report a result on standard output."""
    print(message, flush=True)


def usage(status: int = 2) -> NoReturn:
    """Print the command summary and exit, by default with 2 and on standard
    error, as for a usage error."""
    (sys.stdout if status == 0 else sys.stderr).write(USAGE)
    sys.exit(status)


# ----------
# Processes
# ----------

type Result = subprocess.CompletedProcess[str]

# The lock files this process holds, by descriptor. Every command it runs
# inherits them, as every command run under flock(1) inherits its lock, so
# that a command left running when this process is killed keeps the mirror
# locked until it ends too.
held: list[int] = []

# The variables that point Git at a repository other than the one `-C`
# names, which a Git hook or alias that runs git-mirror may have set. They
# are dropped from the environment of every command, so that none acts on
# the caller's repository instead of a mirror.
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


def run(
    argv: Sequence[str | Path],
    *,
    capture: bool = False,
    quiet: bool = False,
    env: dict[str, str] | None = None,
    timeout: float | None = None,
) -> Result:
    """Run a command, returning its status and, with `capture`, its
    standard output. `quiet` discards its standard error.

    With a `timeout`, the command runs in a process group of its own, with
    no standard input, and the whole group is stopped once it runs out of
    time, as timeout(1) stops it: the status is then 124."""
    args = [os.fspath(arg) for arg in argv]
    with subprocess.Popen(
        args,
        stdin=subprocess.DEVNULL if timeout is not None else None,
        stdout=subprocess.PIPE if capture else None,
        stderr=subprocess.DEVNULL if quiet else None,
        env=ENVIRONMENT if env is None else env,
        encoding="utf-8",
        errors="surrogateescape",
        pass_fds=tuple(held),
        process_group=0 if timeout is not None else None,
    ) as process:
        try:
            out, _ = process.communicate(timeout=timeout)
        except subprocess.TimeoutExpired:
            stop(process, group=True)
            warn(f"gave up after {timeout} seconds: {' '.join(args)}")
            return subprocess.CompletedProcess(args, 124, "", "")
        except BaseException:
            # Interrupted, or terminated: see `terminate`.
            stop(process, group=timeout is not None)
            raise
    # A command killed by a signal has the status a shell would give it.
    status = process.returncode
    if status < 0:
        status = 128 - status
    return subprocess.CompletedProcess(args, status, out or "")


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


# ---------
# Identity
# ---------

# An address with a scheme, and the scp-like `[user@]host:path`, the two
# forms Git accepts for a remote address. Git reads an address as scp-like
# only when a colon comes before any slash, which the second mirrors.
URL_ADDRESS = re.compile(
    r"([A-Za-z][A-Za-z0-9+.-]*)://([^/]*)(/.*)?", re.DOTALL
)
SCP_ADDRESS = re.compile(r"([^/@:]+@)?([^/:]+):(.*)", re.DOTALL)

# The schemes of a hosted remote. file://, and anything else, is not one.
HOSTED_SCHEMES = frozenset(
    {"ssh", "git+ssh", "ssh+git", "https", "http", "git"}
)

# A plain path segment, once lowercased, and a gist's identifier.
SEGMENT = re.compile(r"[a-z0-9._~-]+")
GIST = re.compile(r"[0-9a-f]+")

# Lowercasing that leaves anything but ASCII as it is, for a segment to
# fail on.
ASCII_LOWER = str.maketrans(
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz"
)


def identity(url: str) -> str | None:
    """The repository identity of `url`, as <host>/<path> without `.git`,
    or None if it gets no mirror."""

    # Expand the address as Git itself would, so a `url.<base>.insteadOf`
    # shorthand such as `gh:owner/repo` resolves to the address it stands
    # for. Inside a repository this also resolves a remote's name.
    expanded = output("ls-remote", "--get-url", url)
    if expanded is None:
        return None

    # Split the address into its host and path.
    if match := URL_ADDRESS.fullmatch(expanded):
        if match[1].lower() not in HOSTED_SCHEMES:
            return None
        rest, path = match[2], match[3] or ""
        rest = rest.rpartition("@")[2]  # drop a user, and a password with it
        host = rest.partition(":")[0]  # drop a port
    elif match := SCP_ADDRESS.fullmatch(expanded):
        host, path = match[2], match[3]
    else:
        return None  # a local path

    # Drop a query and a fragment, then the slashes at either end, then a
    # single `.git`, and lowercase what is left: each of the four hosts
    # matches names case-insensitively.
    path = re.split(r"[?#]", path, maxsplit=1)[0]
    path = path.strip("/").removesuffix(".git")
    host = host.translate(ASCII_LOWER)
    path = path.translate(ASCII_LOWER)

    # Every segment must be a plain name: no empty segment, no `.` or `..`,
    # and no `-`, which GitLab uses in its web addresses (`/-/tree/...`).
    segments = path.split("/")
    for segment in segments:
        if not SEGMENT.fullmatch(segment) or segment in {".", "..", "-"}:
            return None

    # Each host has its own shape of path.
    match host:
        case "github.com" | "codeberg.org":
            if len(segments) != 2:
                return None
        case "gitlab.com":
            # A group may hold subgroups, so any depth from owner/repo down.
            if len(segments) < 2:
                return None
        case "gist.github.com":
            # A gist's web address names its owner, `<user>/<id>`; its Git
            # address does not, and the identifier alone is the gist.
            if len(segments) == 2:
                path = segments[1]
            elif len(segments) != 1:
                return None
            if not GIST.fullmatch(path):
                return None
        case _:
            return None

    return f"{host}/{path}"


def ssh_url(ident: str) -> str:
    """The SSH address a mirror fetches from. Every mirror fetches over SSH,
    whichever address it was reached by."""
    host, _, path = ident.partition("/")
    return f"git@{host}:{path}.git"


def mirror_of(ident: str) -> Path:
    """The mirror's directory."""
    return ROOT / f"{ident}.git"


def lock_of(ident: str) -> Path:
    """The mirror's lock file. Locks live apart from the mirrors, so that
    removing a mirror never removes a lock another process is waiting on."""
    return ROOT / ".locks" / f"{ident}.lock"


# ------------
# The network
# ------------


def net(directory: Path, *args: str) -> Result:
    """Run a Git command in `directory` that may reach a remote, returning
    its standard output. It never prompts: no terminal prompt for a
    credential, and SSH in batch mode, so a key that is not in the agent
    fails at once. A remote that does not answer fails after ConnectTimeout,
    and anything else after NET_TIMEOUT seconds. An SSH command the user has
    set, in the environment or as core.sshCommand, is kept, with the options
    appended."""
    ssh = (
        ENVIRONMENT.get("GIT_SSH_COMMAND")
        or output("config", "--get", "core.sshCommand", repo=directory)
        or "ssh"
    )
    env = ENVIRONMENT | {
        "GIT_TERMINAL_PROMPT": "0",
        "GIT_SSH_COMMAND": f"{ssh} -o BatchMode=yes -o ConnectTimeout=10",
    }
    return run(
        ["git", "-C", directory, *args],
        capture=True,
        env=env,
        timeout=NET_TIMEOUT,
    )


# --------
# Locking
# --------


def locked[**P](
    mode: Mode,
    ident: str,
    work: Callable[P, bool],
    *args: P.args,
    **kwargs: P.kwargs,
) -> bool:
    """Do `work` holding the mirror's lock, `exclusive` to change the mirror
    or `shared` to read from it. Fails, without doing it, if the lock cannot
    be had in LOCK_TIMEOUT seconds."""
    path = lock_of(ident)
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        descriptor = os.open(
            path, os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o666
        )
    except OSError as error:
        warn(f"{ident}: cannot open its lock: {error.strerror}")
        return False
    try:
        operation = fcntl.LOCK_SH if mode == "shared" else fcntl.LOCK_EX
        deadline = time.monotonic() + LOCK_TIMEOUT
        while True:
            try:
                fcntl.flock(descriptor, operation | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                if time.monotonic() >= deadline:
                    warn(f"{ident}: timed out waiting for its lock")
                    return False
                time.sleep(0.05)
        held.append(descriptor)
        try:
            return work(*args, **kwargs)
        finally:
            held.remove(descriptor)
    finally:
        # Closing the last descriptor of the lock file releases the lock.
        os.close(descriptor)


# ---------------
# Mirror records
# ---------------

CACHEDIR_TAG = """\
Signature: 8a477f597d28d172789f06886806bc55
# This file is a cache directory tag created by git-mirror.
# For information about cache directory tags, see:
#\thttps://bford.info/cachedir/
"""


def ensure_root() -> bool:
    """Create the cache's root, private to the user since a mirror of a
    private repository is as private as the repository, and tag it as a
    cache directory (https://bford.info/cachedir/) so that backup tools
    such as restic and borg skip it with --exclude-caches."""
    try:
        if not ROOT.is_dir():
            # Every directory made on the way is private too.
            umask = os.umask(0o077)
            try:
                ROOT.mkdir(parents=True, exist_ok=True)
            finally:
                os.umask(umask)
        tag = ROOT / "CACHEDIR.TAG"
        if not tag.is_file():
            tag.write_text(CACHEDIR_TAG, encoding="utf-8")
    except OSError:
        return False
    return True


def get_config(directory: Path, key: str) -> str | None:
    """A value from a mirror's config, or None."""
    return output("config", "--get", key, repo=directory)


def set_config(
    directory: Path, key: str, value: str, *, add: bool = False
) -> bool:
    """Set a value in a mirror's config, or with `add` add another."""
    return succeeds(
        "config", *(["--add"] if add else []), key, value, repo=directory
    )


def profile_of(directory: Path) -> str | None:
    """A mirror's profile, `full` or `pinned`, or None if it has none."""
    return get_config(directory, "mirror.profile")


def mark_used(directory: Path, tags: Iterable[str] = ()) -> bool:
    """Record now as the last use of the mirror and of each tag, as
    `mirror.used` and `mirror.<tag>.used`, which `evict` reads. The timer's
    refresh is not a use, and does not call this."""
    keys = ["mirror.used", *(f"mirror.{tag}.used" for tag in tags)]
    return all(set_config(directory, key, str(NOW)) for key in keys)


def create(ident: str, profile: Profile) -> bool:
    """Create the mirror, if it is missing. It is built beside its final
    path and moved into place only once complete, so an interrupted creation
    never leaves a half-made mirror behind.

    It is a bare repository made by `git init`, not `git clone --mirror`:
    --mirror would fetch every ref, GitHub's refs/pull/* included, and set
    remote.origin.mirror, so that a push from the mirror would force every
    one of its refs upstream."""
    directory = mirror_of(ident)
    if directory.is_dir():
        return True
    tmp = directory.with_name(f"{directory.name}.tmp.{os.getpid()}")
    settings = [
        ("remote.origin.url", ssh_url(ident)),
        # An address no transport accepts, so nothing can push from it.
        ("remote.origin.pushurl", "no-push://git-mirror"),
        ("mirror.profile", profile),
        ("mirror.used", str(NOW)),
    ]
    if profile == "full":
        # Branches and tags under their own names, and nothing else; pruned,
        # so the mirror holds what upstream holds. A `pinned` mirror has no
        # fetch refspec: it only ever fetches what it is asked for, by name.
        settings += [
            ("remote.origin.fetch", "+refs/heads/*:refs/heads/*"),
            ("remote.origin.fetch", "+refs/tags/*:refs/tags/*"),
            ("fetch.prune", "true"),
            ("fetch.pruneTags", "true"),
        ]
    made = False
    try:
        directory.parent.mkdir(parents=True, exist_ok=True)
        shutil.rmtree(tmp, ignore_errors=True)
        made = succeeds("init", "--quiet", "--bare", "--", tmp) and all(
            set_config(tmp, key, value, add=key == "remote.origin.fetch")
            for key, value in settings
        )
        if made:
            tmp.rename(directory)
    except OSError:
        made = False
    if not made:
        shutil.rmtree(tmp, ignore_errors=True)
        warn(f"{ident}: could not create the mirror")
    return made


def has_tag(directory: Path, tag: str) -> bool:
    """Whether the mirror holds `tag`."""
    return succeeds(
        "rev-parse", "--quiet", "--verify", f"refs/tags/{tag}", repo=directory
    )


def refs_under(directory: Path, prefix: str) -> dict[str, str] | None:
    """The refs a mirror holds under `prefix`, such as `refs/tags/`, by
    their names after it, each with the object it holds; or None, with
    Git's own error on standard error, if Git cannot list them, as when
    packed-refs is damaged. A failure is never an empty listing: only one
    that succeeded may let a mirror go for holding nothing."""
    listing = git(
        "for-each-ref",
        "--format=%(objectname) %(refname)",
        prefix,
        repo=directory,
        capture=True,
    )
    if listing.returncode != 0:
        return None
    return listed(listing.stdout, prefix, separator=" ")


def listed(listing: str, prefix: str, separator: str = "\t") -> dict[str, str]:
    """The refs under `prefix` in a listing of `<object><separator><ref>`
    lines, as for-each-ref and ls-remote print, by their names after it."""
    found: dict[str, str] = {}
    for line in listing.splitlines():
        oid, _, ref = line.partition(separator)
        if ref.startswith(prefix):
            found[ref.removeprefix(prefix)] = oid
    return found


# How a `pinned` mirror fetches the refs it names: each at depth 1, and
# following no other tag.
PINNED_FETCH = (
    "fetch",
    "--quiet",
    "--depth",
    "1",
    "--no-tags",
    "--no-write-fetch-head",
    "origin",
)


def fetch_tags(ident: str, tags: Iterable[str]) -> bool:
    """Fetch each tag the mirror lacks, at depth 1 and without following any
    other tag, in one fetch."""
    directory = mirror_of(ident)
    refspecs = [
        f"+refs/tags/{tag}:refs/tags/{tag}"
        for tag in tags
        if not has_tag(directory, tag)
    ]
    if not refspecs:
        return True
    if net(directory, *PINNED_FETCH, *refspecs).returncode != 0:
        warn(f"{ident}: could not fetch {' '.join(refspecs)}")
        return False
    return True


def refresh_full(ident: str) -> bool:
    """Fetch a `full` mirror's branches and tags, pruning what upstream no
    longer has. On success, every ref the mirror holds is one upstream
    holds, at the same object."""
    fetched = net(
        mirror_of(ident),
        "fetch",
        "--quiet",
        "--prune",
        "--prune-tags",
        "--no-write-fetch-head",
        "origin",
    )
    if fetched.returncode != 0:
        warn(f"{ident}: could not refresh")
        return False
    return True


def refresh_pinned(ident: str) -> bool:
    """Bring forward each tag of a `pinned` mirror that upstream has moved,
    at depth 1. Most release tags never move, but a floating one, such as
    GitHub Actions' `v5`, follows each release. One listing finds the moved
    tags, so a mirror with none makes no fetch, and a tag upstream has
    deleted is left as it is, where eviction will keep it."""
    directory = mirror_of(ident)
    held_tags = refs_under(directory, "refs/tags/")
    if held_tags is None:
        warn(f"{ident}: could not refresh: Git could not list its tags")
        return False
    if not held_tags:
        return True
    # --refs: the tag object of an annotated tag, which is what the mirror's
    # ref holds, not the commit it peels to.
    listing = net(
        directory,
        "ls-remote",
        "--refs",
        "origin",
        *(f"refs/tags/{tag}" for tag in sorted(held_tags)),
    )
    if listing.returncode != 0:
        warn(f"{ident}: could not refresh")
        return False
    # ls-remote matches patterns by their tail, so ignore any ref that is
    # not one of the mirror's own tags.
    upstream = listed(listing.stdout, "refs/tags/")
    refspecs = [
        f"+refs/tags/{tag}:refs/tags/{tag}"
        for tag, oid in sorted(upstream.items())
        if tag in held_tags and held_tags[tag] != oid
    ]
    if not refspecs:
        return True
    if net(directory, *PINNED_FETCH, *refspecs).returncode != 0:
        warn(f"{ident}: could not refresh {' '.join(refspecs)}")
        return False
    return True


def refresh(ident: str) -> bool:
    """Refresh a mirror by its profile."""
    match profile_of(mirror_of(ident)):
        case "full":
            return refresh_full(ident)
        case "pinned":
            return refresh_pinned(ident)
        case _:
            return True  # not one git-mirror made: leave it be


def mirrors() -> list[str]:
    """The identity of every mirror in the cache."""
    found: list[str] = []
    if not ROOT.is_dir():
        return found
    # A mirror is a directory named *.git with a config naming its profile;
    # one being created (*.tmp.<pid>) is not one yet.
    for parent, directories, _ in ROOT.walk():
        descend: list[str] = []
        for name in sorted(directories):
            path = parent / name
            if (parent == ROOT and name == ".locks") or path.is_symlink():
                continue
            if not name.endswith(".git"):
                descend.append(name)
            elif (path / "config").is_file() and profile_of(path) is not None:
                found.append(
                    path.relative_to(ROOT).as_posix().removesuffix(".git")
                )
        directories[:] = descend
    return found


def remove(ident: str) -> bool:
    """Delete a mirror, and the directories above it that are left empty.
    The caller holds its exclusive lock."""
    directory = mirror_of(ident)
    # Out of sight first, in one rename, so no reader finds it half-deleted.
    gone = directory.with_name(f"{directory.name}.evict.{os.getpid()}")
    try:
        directory.rename(gone)
        shutil.rmtree(gone)
    except OSError as error:
        warn(f"{ident}: could not remove the mirror: {error.strerror}")
        return False
    parent = directory.parent
    while parent != ROOT:
        try:
            parent.rmdir()
        except OSError:
            break
        parent = parent.parent
    return True


# ---------
# Commands
# ---------


def cmd_path(args: list[str]) -> int:
    """git mirror path <url>"""
    if len(args) != 1:
        usage()
    ident = identity(args[0])
    if ident is None:
        warn(f"no mirror for {args[0]}")
        return 1
    say(str(mirror_of(ident)))
    return 0


def cmd_fetch(args: list[str]) -> int:
    """git mirror fetch [--pinned] <url> [<tag>...]"""
    profile: Profile = "full"
    if args[:1] == ["--pinned"]:
        profile = "pinned"
        args = args[1:]
    if not args:
        usage()
    return fetch(args[0], profile, args[1:], show=True)


def fetch(url: str, profile: Profile, names: list[str], *, show: bool) -> int:
    """`fetch`'s work, printing the mirror's path with `show`."""
    # Accept refs/tags/<tag> as well as <tag>, and refuse anything that is
    # not a valid tag name before it reaches a refspec or a config key.
    tags: list[str] = []
    for name in names:
        tag = name.removeprefix("refs/tags/")
        if not succeeds("check-ref-format", f"refs/tags/{tag}"):
            warn(f"not a tag name: {tag}")
            return 1
        tags.append(tag)
    tags = list(dict.fromkeys(tags))

    ident = identity(url)
    if ident is None:
        warn(f"no mirror for {url}")
        return 1
    if not ensure_root():
        warn(f"cannot create {ROOT}")
        return 1
    ok = locked("exclusive", ident, fetch_locked, ident, profile, tags, show)
    return 0 if ok else 1


def fetch_locked(
    ident: str, profile: Profile, tags: list[str], show: bool
) -> bool:
    """`fetch`'s work, under the mirror's exclusive lock."""
    directory = mirror_of(ident)
    if not create(ident, profile):
        return False

    # A mirror keeps the profile it was created with, whatever it is asked
    # for later. A `full` one holds every tag anyway, at full depth.
    match profile_of(directory):
        case "pinned":
            if not fetch_tags(ident, tags):
                return False
        case "full":
            # Refresh, unless the request names tags and all of them are
            # here already: a tag does not move, so then there is nothing to
            # fetch.
            missing = not tags or not all(
                has_tag(directory, tag) for tag in tags
            )
            if missing and not refresh_full(ident):
                return False
            for tag in tags:
                if not has_tag(directory, tag):
                    warn(f"{ident}: upstream has no tag {tag}")
                    return False
        case _:
            warn(f"{ident}: not a mirror git-mirror made")
            return False
    if not mark_used(directory, tags):
        warn(f"{ident}: could not record its use")
        return False
    if show:
        say(str(directory))
    return True


def cmd_clone(args: list[str]) -> int:
    """git mirror clone <url> [<dir>] [<git-clone-option>...]"""
    if not args:
        usage()
    url, options = args[0], args[1:]
    target: list[str] = []
    if options and not options[0].startswith("-"):
        target, options = options[:1], options[1:]

    # No identity: an ordinary clone, as though this script were not here.
    ident = identity(url)
    if ident is None:
        return git("clone", *options, "--", url, *target).returncode

    # Bring the mirror up to date first, best effort: a failure here, from
    # an unwritable cache to a refused key, only means fewer local objects.
    if fetch(url, "full", [], show=False) != 0:
        warn(f"{ident}: cloning without a fresh mirror")
    directory = mirror_of(ident)

    # Clone under the mirror's shared lock, so that no refresh or eviction
    # prunes an object while the clone is reading it.
    #
    # --reference-if-able borrows the mirror's objects when it exists, and
    # clones normally when it does not. --dissociate then copies the borrowed
    # objects into the clone and drops its objects/info/alternates, so the
    # clone owns everything and shares no file with the mirror. The clone's
    # remote is <url>, never the mirror. A shallow (`pinned`) mirror is not
    # offered: it cannot supply a full history.
    if directory.is_dir() and profile_of(directory) == "full":
        reference = ["--reference-if-able", str(directory), "--dissociate"]
        argv = ["clone", *reference, *options, "--", url, *target]
        if locked("shared", ident, lambda: git(*argv).returncode == 0):
            return 0
        # Clone again with no mirror at all, unless the clone itself made its
        # target, in which case its own error is the one that matters.
        if target and Path(target[0]).exists():
            return 1
        warn(f"{ident}: cloning without the mirror")
    return git("clone", *options, "--", url, *target).returncode


def cmd_absorb(args: list[str]) -> int:
    """git mirror absorb <dir>"""
    if len(args) != 1:
        usage()
    clone = args[0]
    # `remote get-url` expands insteadOf, and, unlike `ls-remote --get-url`,
    # fails when there is no origin rather than echoing the name back.
    url = output("remote", "get-url", "origin", repo=clone)
    if url is None:
        warn(f"{clone}: not a clone with an origin")
        return 1
    ident = identity(url)
    if ident is None:
        warn(f"no mirror for {url}")
        return 1
    if not ensure_root():
        warn(f"cannot create {ROOT}")
        return 1
    git_dir = output("rev-parse", "--absolute-git-dir", repo=clone)
    if git_dir is None:
        warn(f"{clone}: not a clone with an origin")
        return 1
    return (
        0 if locked("exclusive", ident, absorb_locked, ident, git_dir) else 1
    )


def absorb_locked(ident: str, clone: str) -> bool:
    """`absorb`'s work, under the mirror's exclusive lock."""
    directory = mirror_of(ident)
    if not create(ident, "full"):
        return False
    if profile_of(directory) != "full":
        warn(f"{ident}: a pinned mirror takes no clone's history")
        return False

    # Fetch from the clone's own repository, a local path, so no network is
    # involved; a fetch, unlike a local clone, never hardlinks. Only the
    # clone's record of its remote comes across, refs/remotes/origin/* as
    # the mirror's branches: never a local branch or tag, which upstream may
    # lack, so that eviction never loses anything. The remote's HEAD is a
    # pointer, not a branch, and stays out. --no-prune, since the clone's
    # record may lack branches the mirror rightly has.
    fetched = git(
        "fetch",
        "--quiet",
        "--no-tags",
        "--no-prune",
        "--no-write-fetch-head",
        clone,
        "+refs/remotes/origin/*:refs/heads/*",
        "^refs/remotes/origin/HEAD",
        repo=directory,
    )
    if fetched.returncode != 0:
        warn(f"{ident}: could not absorb {clone}")
        return False
    if not mark_used(directory):
        warn(f"{ident}: could not record its use")
        return False
    return True


def cmd_refresh(args: list[str]) -> int:
    """git mirror refresh"""
    if args:
        usage()
    status = 0
    for ident in mirrors():
        if not locked("exclusive", ident, refresh, ident):
            status = 1
    return status


def cmd_evict(args: list[str]) -> int:
    """git mirror evict [--dry-run]"""
    if args not in ([], ["--dry-run"]):
        usage()
    dry_run = bool(args)
    status = 0
    for ident in mirrors():
        if not locked("exclusive", ident, evict_locked, ident, dry_run):
            status = 1
    return status


def stale(directory: Path, key: str) -> bool:
    """Whether the use recorded under `key` is older than MAX_AGE_DAYS. A
    missing record falls back on the mirror's own."""
    used = get_config(directory, key) or get_config(directory, "mirror.used")
    try:
        when = int(used or "0")
    except ValueError:
        when = 0
    return NOW - when > MAX_AGE_DAYS * 86400


def evict_locked(ident: str, dry_run: bool) -> bool:
    """`evict`'s work on one mirror, under its exclusive lock. Nothing goes
    unless upstream is confirmed to have it; an unreachable remote, a
    refused key or a differing object confirms nothing, and the next run
    tries again."""
    directory = mirror_of(ident)
    # Another process may have removed it since it was listed.
    if not directory.is_dir():
        return True
    match profile_of(directory):
        case "pinned":
            return evict_pinned(ident, dry_run)
        case "full":
            return evict_full(ident, dry_run)
        case _:
            return True  # not one git-mirror made: leave it be


def evict_full(ident: str, dry_run: bool) -> bool:
    """A `full` mirror unused for too long goes after a successful pruning
    fetch, which leaves it holding only refs that upstream holds at the same
    objects."""
    if not stale(mirror_of(ident), "mirror.used"):
        return True
    if dry_run:
        say(f"would remove {ident}, once refreshed")
        return True
    if not refresh_full(ident):
        warn(f"{ident}: unused, but kept: upstream could not confirm it")
        return False
    if not remove(ident):
        return False
    say(f"removed {ident}")
    return True


def evict_pinned(ident: str, dry_run: bool) -> bool:
    """Each tag unused for too long goes once upstream reports it at the
    object the mirror holds; a mirror left with no tag goes too."""
    directory = mirror_of(ident)
    ok = True

    # The tags unused for too long, with the objects the mirror holds.
    tags = refs_under(directory, "refs/tags/")
    if tags is None:
        warn(f"{ident}: kept: Git could not list its tags")
        return False
    unused = {
        tag: oid
        for tag, oid in tags.items()
        if stale(directory, f"mirror.{tag}.used")
    }

    if unused:
        # What upstream has for them, in one round trip. --refs leaves out
        # the peeled `^{}` lines, so an annotated tag is compared by its tag
        # object, which is what the mirror's ref holds.
        listing = net(
            directory,
            "ls-remote",
            "--refs",
            "origin",
            *(f"refs/tags/{tag}" for tag in sorted(unused)),
        )
        if listing.returncode == 0:
            upstream = listed(listing.stdout, "refs/tags/")
            for tag, oid in sorted(unused.items()):
                if upstream.get(tag) != oid:
                    warn(
                        f"{ident}: tag {tag} unused, but kept:"
                        " upstream differs"
                    )
                    ok = False
                elif dry_run:
                    say(f"would remove {ident} tag {tag}")
                elif succeeds(
                    "update-ref", "-d", f"refs/tags/{tag}", oid, repo=directory
                ):
                    section = f"mirror.{tag}"
                    succeeds(
                        "config", "--remove-section", section, repo=directory
                    )
                    say(f"removed {ident} tag {tag}")
                else:
                    warn(
                        f"{ident}: tag {tag} unused, but could not be removed"
                    )
                    ok = False
        else:
            warn(f"{ident}: unused tags kept: upstream could not confirm them")
            ok = False
    if dry_run:
        return ok

    # A mirror with no tag left holds nothing worth keeping. One that lost
    # tags drops their objects now, along with the shallow boundaries that
    # only they needed.
    remaining = refs_under(directory, "refs/tags/")
    if remaining is None:
        warn(f"{ident}: kept: Git could not list its tags")
        return False
    if not remaining:
        if not remove(ident):
            return False
        say(f"removed {ident}")
    elif unused:
        succeeds("gc", "--quiet", "--prune=now", repo=directory)
    return ok


# -----
# Main
# -----

COMMANDS: dict[str, Callable[[list[str]], int]] = {
    "path": cmd_path,
    "fetch": cmd_fetch,
    "clone": cmd_clone,
    "absorb": cmd_absorb,
    "refresh": cmd_refresh,
    "evict": cmd_evict,
}


def terminate(signum: int, _frame: FrameType | None) -> NoReturn:
    """On a request to stop, unwind as an interruption does, so that the
    command running is stopped and every lock released on the way out."""
    sys.exit(128 + signum)


def dispatch(argv: list[str]) -> int:
    """Run the command `argv` names, returning its exit status."""
    if not argv:
        usage()
    command, args = argv[0], argv[1:]
    if command in {"-h", "--help", "help"}:
        usage(0)
    handler = COMMANDS.get(command)
    if handler is None:
        warn(f"unknown command: {command}")
        usage()
    return handler(args)


def main() -> NoReturn:
    """The `git-mirror` command."""
    signal.signal(signal.SIGTERM, terminate)
    signal.signal(signal.SIGHUP, terminate)
    try:
        sys.exit(dispatch(sys.argv[1:]))
    except KeyboardInterrupt:
        sys.exit(130)
    except OSError as error:
        warn(str(error))
        sys.exit(1)
