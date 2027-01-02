# vim:set expandtab shiftwidth=4 filetype=python:
# SPDX-License-Identifier: (0BSD OR CC0-1.0)

#
#
# ~chewygumxx/dotfiles.git
# ::: :/src/dotfiles/git_mirror/store.py
#
#

"""The cache, its mirrors and what each records of itself.

Layout, under ${XDG_CACHE_HOME:-$HOME/.cache}/git/mirror/:

    CACHEDIR.TAG                so backup tools skip the tree
    <host>/<path>.git/          one bare mirror per repository identity
    .locks/<host>/<path>.lock   its lock file, never deleted
    .probe.*/                   a scratch repository of `cleanup`'s, briefly

A mirror is either `full`, with every branch and tag at full history,
refreshed and pruned as upstream changes, or `partial`, with only the
refs asked for, each at the mirror's depth. Either keeps each commit
asked for by its ID under refs/git-mirror/commits/<id>, which no refresh
fetches into or prunes. Its own config records:

    mirror.layout               2, this layout
    mirror.profile              full or partial
    mirror.depth                a partial mirror's depth; none, full history
    mirror.created              when it was made, as a Unix time
    mirror.fetched              its last request by `fetch`
    mirror.cloned               its last request by `clone`
    mirror-ref.<ref>.used       the last request for a ref: refs/tags/<t>,
                                refs/heads/<b>, or a commit's ID

The timer's refresh is no request, and records nothing.
"""

import contextlib
import os
import re
import shutil
import tempfile
import time
from collections.abc import Generator, Iterable
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from dotfiles import process
from dotfiles.git_mirror.identity import ssh_url
from dotfiles.process import Result, output, succeeds

# The cache's root. Only git-mirror needs to know it.
ROOT = (
    Path(os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache")
    / "git"
    / "mirror"
)

# Seconds without a request after which `cleanup` considers a ref, or a
# mirror, and seconds to wait for another process's lock on a mirror.
MAX_AGE = 90 * 86400
LOCK_TIMEOUT = 300

# Now, as a Unix time, for the records and for cleanup.
NOW = int(time.time())

LAYOUT = "2"

# Where a mirror keeps the commits asked for by their IDs, and where a
# commit fetched by its ID waits until it is verified as one, with all its
# checkout needs: an object that is no commit, or one missing some of its
# tree, never reaches COMMITS.
COMMITS = "refs/git-mirror/commits/"
INCOMING = "refs/git-mirror/incoming/"

# A full commit ID, of SHA-1 or of SHA-256.
FULL_ID = re.compile(r"[0-9a-f]{40}|[0-9a-f]{64}")

type Profile = Literal["full", "partial"]
type Kind = Literal["tag", "branch", "commit"]

CACHEDIR_TAG = """\
Signature: 8a477f597d28d172789f06886806bc55
# This file is a cache directory tag created by git-mirror.
# For information about cache directory tags, see:
#\thttps://bford.info/cachedir/
"""


# What makes a mirror full: its branches and tags under their own names,
# and nothing else, such as GitHub's refs/pull/*; pruned, so that it holds
# what upstream holds.
FULL = [
    ("remote.origin.fetch", "+refs/heads/*:refs/heads/*"),
    ("remote.origin.fetch", "+refs/tags/*:refs/tags/*"),
    ("fetch.prune", "true"),
    ("fetch.pruneTags", "true"),
]


class Failure(Exception):
    """What went wrong with a mirror, to report on standard error."""


@dataclass(frozen=True, order=True)
class Ref:
    """A ref a mirror holds or is asked for: a tag or a branch by its full
    name, or a commit by its ID."""

    name: str

    @property
    def kind(self) -> Kind:
        if self.name.startswith("refs/tags/"):
            return "tag"
        if self.name.startswith("refs/heads/"):
            return "branch"
        return "commit"

    @property
    def local(self) -> str:
        """The ref that holds it in a mirror."""
        return COMMITS + self.name if self.kind == "commit" else self.name

    @property
    def refspec(self) -> str:
        """The refspec that fetches it into a mirror: a tag or a branch
        forced to where upstream has it, a commit by its ID into INCOMING,
        to wait there until verified."""
        if self.kind == "commit":
            return f"{self.name}:{INCOMING}{self.name}"
        return f"+{self.name}:{self.local}"

    @property
    def format(self) -> str | None:
        """The object format a commit's ID is of, or None for a name."""
        if self.kind != "commit":
            return None
        return "sha256" if len(self.name) == 64 else "sha1"


def ensure_root() -> None:
    """Create the cache's root, private to the user since a mirror of a
    private repository is as private as the repository, and tag it as a
    cache directory (https://bford.info/cachedir/), so that backup tools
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
    except OSError as error:
        message = f"cannot create {ROOT}: {error.strerror}"
        raise Failure(message) from error


@dataclass(frozen=True)
class Mirror:
    """The mirror of a repository identity, which may not exist yet."""

    ident: str

    @property
    def path(self) -> Path:
        return ROOT / f"{self.ident}.git"

    @property
    def url(self) -> str:
        return ssh_url(self.ident)

    def exists(self) -> bool:
        return (self.path / "config").is_file()

    @contextlib.contextmanager
    def locked(self, mode: process.Mode = "exclusive") -> Generator[None]:
        """Hold the mirror's lock, `exclusive` to change it or `shared` to
        read from it. Locks live apart from the mirrors, so that removing a
        mirror never removes a lock another process is waiting on."""
        # The root first, so that the lock's directories are made inside it,
        # private, whichever command takes a lock first.
        ensure_root()
        path = ROOT / ".locks" / f"{self.ident}.lock"
        try:
            with process.locked(path, mode, LOCK_TIMEOUT):
                yield
        except process.LockTimeout:
            message = f"{self.ident}: timed out waiting for its lock"
            raise Failure(message) from None
        except OSError as error:
            message = f"{self.ident}: cannot open its lock: {error.strerror}"
            raise Failure(message) from error

    # -- records

    def get(self, key: str) -> str | None:
        return output("config", "--get", key, repo=self.path)

    def set(self, key: str, value: str) -> None:
        if not succeeds("config", key, value, repo=self.path):
            message = f"{self.ident}: could not record {key}"
            raise Failure(message)

    def number(self, key: str) -> int | None:
        value = self.get(key)
        try:
            return int(value) if value is not None else None
        except ValueError:
            return None

    def legacy(self) -> bool:
        """Whether an earlier git-mirror made it, in the layout before this
        one, which every reader here still reads as this one would have it,
        so that a dry run need not upgrade it first."""
        return self.get("mirror.layout") != LAYOUT

    def profile(self) -> Profile | None:
        """Its profile, or None if git-mirror did not make it. An earlier
        git-mirror's `pinned` mirror reads as partial."""
        match self.get("mirror.profile"):
            case "full":
                return "full"
            case "partial":
                return "partial"
            case "pinned" if self.legacy():
                return "partial"
            case _:
                return None

    def depth(self) -> int | None:
        """A partial mirror's depth, or None for full history. An earlier
        git-mirror's `pinned` mirror was of depth 1."""
        if self.legacy() and self.get("mirror.profile") == "pinned":
            return 1
        return self.number("mirror.depth")

    def last_request(self) -> int:
        """When it was last asked for, or else made."""
        keys = ("mirror.fetched", "mirror.cloned", "mirror.created")
        if self.legacy():
            keys = ("mirror.used",)
        times = (self.number(key) for key in keys)
        return max((t for t in times if t is not None), default=0)

    def uses(self) -> dict[Ref, int]:
        """The last request for each ref, as recorded; in an earlier
        git-mirror's layout, each tag's `mirror.<tag>.used`."""
        if self.legacy():
            pattern, prefix = r"^mirror\..*\.used$", "mirror."
        else:
            pattern, prefix = r"^mirror-ref\..*\.used$", "mirror-ref."
        listing = output("config", "--get-regexp", pattern, repo=self.path)
        found: dict[Ref, int] = {}
        for line in (listing or "").splitlines():
            key, _, value = line.partition(" ")
            name = key.removeprefix(prefix).removesuffix(".used")
            if self.legacy():
                if name == "used":
                    continue  # mirror.used, the mirror's own
                name = f"refs/tags/{name}"
            with contextlib.suppress(ValueError):
                found[Ref(name)] = int(value)
        return found

    def last_use(self, ref: Ref) -> int:
        """When `ref` was last asked for, or else the mirror was."""
        return self.uses().get(ref) or self.last_request()

    def mark(self, refs: Iterable[Ref] = (), *, cloned: bool = False) -> None:
        """Record now as the last request for the mirror and each ref."""
        self.set("mirror.fetched", str(NOW))
        if cloned:
            self.set("mirror.cloned", str(NOW))
        for ref in refs:
            self.set(f"mirror-ref.{ref.name}.used", str(NOW))

    def forget(self, ref: Ref) -> None:
        """Drop the record of a ref the mirror no longer holds."""
        section = f"mirror-ref.{ref.name}"
        succeeds("config", "--remove-section", section, repo=self.path)

    # -- refs and objects

    def refs(self, *prefixes: str) -> dict[str, str]:
        """The refs the mirror holds under `prefixes`, by full name, each
        with the object it holds. Raises Failure, with Git's own error on
        standard error, if Git cannot list them, as when packed-refs is
        damaged: a failure is never an empty listing, so that only one that
        succeeded may let a mirror go for holding nothing."""
        listing = process.git(
            "for-each-ref",
            "--format=%(objectname) %(refname)",
            *prefixes,
            repo=self.path,
            capture=True,
        )
        if listing.returncode != 0:
            message = f"{self.ident}: Git could not list its refs"
            raise Failure(message)
        found: dict[str, str] = {}
        for line in listing.stdout.splitlines():
            oid, _, name = line.partition(" ")
            found[name] = oid
        return found

    def held(self) -> dict[Ref, str]:
        """Every tag, branch and kept commit the mirror holds, each with
        the object that holds it."""
        found: dict[Ref, str] = {}
        for name, oid in self.refs("refs/tags/", "refs/heads/").items():
            found[Ref(name)] = oid
        for name, oid in self.refs(COMMITS).items():
            found[Ref(name.removeprefix(COMMITS))] = oid
        return found

    def holds(self, ref: Ref) -> str | None:
        """The object the mirror holds for `ref`: for a commit, only if it
        holds all its checkout needs too."""
        if ref.kind == "commit":
            return ref.name if self.has_commit(ref.name) else None
        return output(
            "rev-parse", "--quiet", "--verify", ref.local, repo=self.path
        )

    def has_commit(self, oid: str) -> bool:
        """Whether the mirror holds commit `oid` and all its checkout
        needs: its tree, each tree under that, and the blob of every file.
        rev-list fails on the first object it lacks."""
        kind = output("cat-file", "-t", oid, repo=self.path)
        return kind == "commit" and succeeds(
            "rev-list",
            "--objects",
            "--quiet",
            f"{oid}^{{tree}}",
            repo=self.path,
        )

    def deep_enough(self, oid: str, depth: int | None) -> bool:
        """Whether the mirror holds the history of commit `oid` to `depth`,
        `oid` itself its first generation, or all of it with None: whether
        no shallow boundary, a commit whose parents it lacks, lies closer to
        `oid` than that. A reader fetching `oid` at that depth from the
        mirror would otherwise get less than upstream would give it."""
        boundaries = self.shallow_commits()
        if not boundaries:
            return True
        if depth is None:
            return not any(
                succeeds("merge-base", "--is-ancestor", b, oid, repo=self.path)
                for b in boundaries
            )
        frontier = {oid}
        for _ in range(depth - 1):
            if frontier & boundaries:
                return False
            listing = output(
                "rev-list", "--no-walk", "--parents", *frontier, repo=self.path
            )
            if listing is None:
                return False
            frontier = {
                parent
                for line in listing.splitlines()
                for parent in line.split()[1:]
            }
            if not frontier:
                return True
        return True

    def shallow_commits(self) -> frozenset[str]:
        """The mirror's shallow boundaries: the commits it holds without
        their parents."""
        try:
            text = (self.path / "shallow").read_text(encoding="utf-8")
        except FileNotFoundError:
            return frozenset()
        lines = (line.strip() for line in text.splitlines())
        return frozenset(line for line in lines if line)

    def object_format(self) -> str:
        form = output("rev-parse", "--show-object-format", repo=self.path)
        return form or "sha1"

    def keep(self, oid: str) -> bool:
        """Keep a commit the mirror holds under its own ref."""
        return succeeds("update-ref", COMMITS + oid, oid, repo=self.path)

    def clear_incoming(self) -> None:
        """Drop every ref a fetch by ID left waiting in INCOMING: a commit
        verified has been kept under COMMITS by then, and anything else
        must not stay."""
        for name, oid in self.refs(INCOMING).items():
            succeeds("update-ref", "-d", name, oid, repo=self.path)

    def drop(self, ref: Ref, oid: str) -> bool:
        """Remove a ref, if it still holds `oid`, and its record."""
        if not succeeds("update-ref", "-d", ref.local, oid, repo=self.path):
            return False
        self.forget(ref)
        return True

    def reachable(self, oid: str) -> bool:
        """Whether a branch or a tag of the mirror holds commit `oid`."""
        return bool(
            output(
                "for-each-ref",
                "--count=1",
                f"--contains={oid}",
                "refs/heads/",
                "refs/tags/",
                repo=self.path,
            )
        )

    def shallow(self) -> bool:
        is_shallow = "--is-shallow-repository"
        return output("rev-parse", is_shallow, repo=self.path) == "true"

    def gc(self) -> None:
        """Drop the objects, and the shallow boundaries, that only removed
        refs needed."""
        succeeds("gc", "--quiet", "--prune=now", repo=self.path)

    # -- the network

    def remote(self, *args: str, hold_errors: bool = False) -> Result:
        """A Git command in the mirror that may reach its upstream."""
        return process.remote(self.path, *args, hold_errors=hold_errors)

    def upstream_has(self, oid: str) -> bool:
        """Whether upstream still serves object `oid`, asked for by its ID
        alone: fetched at depth 1, without its trees where the server
        filters, into a scratch repository beside the mirrors that is thrown
        away after. A refusal, an unreachable remote or a refused key
        confirms nothing."""
        expected = output("cat-file", "-t", oid, repo=self.path)
        form = output("rev-parse", "--show-object-format", repo=self.path)
        try:
            with tempfile.TemporaryDirectory(
                prefix=".probe.", dir=ROOT
            ) as tmp:
                scratch = Path(tmp)
                made = succeeds(
                    "init",
                    "--quiet",
                    "--bare",
                    f"--object-format={form or 'sha1'}",
                    "--",
                    scratch,
                )
                probe = ("--depth", "1", "--filter=tree:0", "--no-tags")
                fetched = made and (
                    process.remote(
                        scratch,
                        "fetch",
                        "--quiet",
                        *probe,
                        "--no-write-fetch-head",
                        self.url,
                        oid,
                    ).returncode
                    == 0
                )
                # Asked of the object itself: the scratch repository is a
                # partial clone, and a lookup that peeled to a tree would
                # fetch the tree.
                found = output("cat-file", "-t", oid, repo=scratch)
                return fetched and found is not None and found == expected
        except OSError:
            return False

    # -- making and unmaking

    def create(
        self, profile: Profile, depth: int | None, form: str = "sha1"
    ) -> None:
        """Create the mirror. It is built beside its final path and moved
        into place only once complete, so an interrupted creation never
        leaves a half-made mirror behind.

        It is a bare repository made by `git init`, not `git clone
        --mirror`: --mirror would fetch every ref, GitHub's refs/pull/*
        included, and set remote.origin.mirror, so that a push from the
        mirror would force every one of its refs upstream. Its object
        format is `form`, never the user's init.defaultObjectFormat: SHA-1,
        as every host provided for serves, unless the request that makes
        it names a SHA-256 commit."""
        tmp = self.path.with_name(f"{self.path.name}.tmp.{os.getpid()}")
        settings = [
            ("remote.origin.url", self.url),
            # An address no transport accepts, so nothing can push from it.
            ("remote.origin.pushurl", "no-push://git-mirror"),
            ("mirror.layout", LAYOUT),
            ("mirror.profile", profile),
            ("mirror.created", str(NOW)),
        ]
        if profile == "full":
            settings += FULL
        elif depth is not None:
            settings.append(("mirror.depth", str(depth)))
        made = False
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            shutil.rmtree(tmp, ignore_errors=True)
            init = ("init", "--quiet", "--bare", f"--object-format={form}")
            made = succeeds(*init, "--", tmp) and all(
                succeeds("config", "--add", key, value, repo=tmp)
                for key, value in settings
            )
            if made:
                tmp.rename(self.path)
        except OSError:
            made = False
        if not made:
            shutil.rmtree(tmp, ignore_errors=True)
            message = f"{self.ident}: could not create the mirror"
            raise Failure(message)

    def promote(self) -> None:
        """Give a partial mirror the refspecs of a full one, which the next
        fetch follows, deepening it. It stays partial, at its depth, until
        `promoted` finds the fetch made it whole, so that an interrupted or
        failed promotion never leaves a shallow mirror marked full; the
        next request for a full mirror takes it up again. A mirror only ever
        becomes full, never partial."""
        for key, _ in FULL:
            succeeds("config", "--unset-all", key, repo=self.path)
        made = all(
            succeeds("config", "--add", key, value, repo=self.path)
            for key, value in FULL
        )
        if not made:
            message = f"{self.ident}: could not make the mirror full"
            raise Failure(message)

    def promoted(self) -> None:
        """Mark a promoted mirror full, once its history is whole. Raises
        Failure, leaving it partial, while it is still shallow, as when
        upstream no longer has the history of a commit it keeps."""
        if self.shallow():
            message = (
                f"{self.ident}: could not deepen it to full history;"
                " it stays partial"
            )
            raise Failure(message)
        self.set("mirror.profile", "full")
        succeeds("config", "--unset", "mirror.depth", repo=self.path)

    def upgrade(self) -> None:
        """Bring a mirror of an earlier git-mirror to this layout: a
        `pinned` one, of tags at depth 1, becomes a partial mirror of depth
        1, each tag's `mirror.<tag>.used` its `mirror-ref` record."""
        if not self.exists() or self.get("mirror.layout") == LAYOUT:
            return
        used = self.get("mirror.used") or str(NOW)
        match self.get("mirror.profile"):
            case "full":
                pass
            case "pinned":
                for name in self.refs("refs/tags/"):
                    tag = name.removeprefix("refs/tags/")
                    when = self.get(f"mirror.{tag}.used") or used
                    self.set(f"mirror-ref.{name}.used", when)
                    section = f"mirror.{tag}"
                    succeeds(
                        "config", "--remove-section", section, repo=self.path
                    )
                self.set("mirror.profile", "partial")
                self.set("mirror.depth", "1")
            case _:
                return  # not one git-mirror made: leave it be
        self.set("mirror.created", used)
        self.set("mirror.fetched", used)
        succeeds("config", "--unset", "mirror.used", repo=self.path)
        self.set("mirror.layout", LAYOUT)

    def remove(self) -> None:
        """Delete the mirror, and the directories above it that are left
        empty. The caller holds its exclusive lock."""
        # Out of sight first, in one rename, so no reader finds it
        # half-deleted.
        gone = self.path.with_name(f"{self.path.name}.gone.{os.getpid()}")
        try:
            self.path.rename(gone)
            shutil.rmtree(gone)
        except OSError as error:
            message = f"{self.ident}: could not remove it: {error.strerror}"
            raise Failure(message) from error
        parent = self.path.parent
        while parent != ROOT:
            try:
                parent.rmdir()
            except OSError:
                break
            parent = parent.parent


def mirrors() -> list[Mirror]:
    """Every mirror in the cache, git-mirror's or not: a bare repository in
    a directory named <name>.git. One being made (*.tmp.<pid>) or removed
    is not one; neither are the locks, the scratch repositories, nor a
    checkout's own .git, which is no mirror and never removed."""
    found: list[Mirror] = []
    if not ROOT.is_dir():
        return found
    for parent, directories, _ in ROOT.walk():
        descend: list[str] = []
        for name in sorted(directories):
            path = parent / name
            if (parent == ROOT and name.startswith(".")) or path.is_symlink():
                continue
            if not name.endswith(".git"):
                descend.append(name)
            elif name == ".git":
                continue  # a checkout's: neither a mirror nor to descend
            elif (path / "config").is_file() and bare(path):
                ident = path.relative_to(ROOT).as_posix().removesuffix(".git")
                found.append(Mirror(ident))
        directories[:] = descend
    return found


def bare(path: Path) -> bool:
    """Whether a repository is bare, as every mirror is."""
    return output("config", "--get", "core.bare", repo=path) == "true"
