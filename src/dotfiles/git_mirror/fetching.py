# vim:set expandtab shiftwidth=4 filetype=python:
# SPDX-License-Identifier: (0BSD OR CC0-1.0)

#
#
# ~chewygumxx/dotfiles.git
# ::: :/src/dotfiles/git_mirror/fetching.py
#
#

"""Fetching into mirrors, refreshing them, and cloning from them."""

import sys
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

from dotfiles import process
from dotfiles.git_mirror.identity import identity
from dotfiles.git_mirror.store import (
    FULL_ID,
    Failure,
    Mirror,
    Ref,
    ensure_root,
    mirrors,
)
from dotfiles.process import git, output, succeeds

type Status = Literal["held", "fetched", "missing"]


@dataclass
class Outcome:
    """What became of one ref a request named."""

    request: str
    ref: Ref | None
    status: Status
    oid: str | None = None
    reason: str | None = None


@dataclass
class Report:
    """What a fetch did to a mirror."""

    mirror: Mirror
    outcomes: list[Outcome] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return all(o.status != "missing" for o in self.outcomes)


def quiet() -> list[str]:
    """Git's --quiet, unless --verbose asked to see what it does."""
    return [] if process.trace else ["--quiet"]


def mirror_of(url: str) -> Mirror:
    """The mirror of `url`, which may not exist yet."""
    ident = identity(url)
    if ident is None:
        message = f"no mirror for {url}"
        raise Failure(message)
    return Mirror(ident)


# --------------------------------------------------------------------------
# Requests
# --------------------------------------------------------------------------


def parse(request: str) -> Ref | str:
    """A ref a request names, or, for a bare name, the name, which the
    mirror or upstream resolves as `git fetch` would, a tag before a
    branch. Raises ValueError for anything else: a refspec with a
    destination, a forced or negative one, a ref neither a tag nor a
    branch, an abbreviated commit ID, or a name Git refuses."""
    if FULL_ID.fullmatch(request.lower()):
        return Ref(request.lower())
    if request.startswith(("+", "^")) or ":" in request:
        message = f"{request}: name a tag, a branch or a commit, no refspec"
        raise ValueError(message)
    if request.startswith("refs/"):
        if not request.startswith(("refs/tags/", "refs/heads/")):
            message = f"{request}: neither a tag nor a branch"
            raise ValueError(message)
        if not succeeds("check-ref-format", request):
            message = f"{request}: not a valid ref name"
            raise ValueError(message)
        return Ref(request)
    if not succeeds("check-ref-format", f"refs/tags/{request}"):
        message = f"{request}: not a valid tag or branch name"
        raise ValueError(message)
    return request


def resolve(
    mirror: Mirror, names: Sequence[str]
) -> tuple[dict[str, Ref | None], str | None]:
    """The tag or branch each bare name stands for, a tag first, as `git
    fetch` resolves one: as the mirror holds it, or else as upstream
    lists it, in one listing. None for a name upstream has neither of; with
    it, why, should upstream not have been asked."""
    found: dict[str, Ref | None] = {}
    unknown: list[str] = []
    for name in names:
        for ref in (Ref(f"refs/tags/{name}"), Ref(f"refs/heads/{name}")):
            if mirror.holds(ref):
                found[name] = ref
                break
        else:
            unknown.append(name)
    if unknown:
        patterns = [
            f"refs/{kind}/{name}"
            for name in unknown
            for kind in ("tags", "heads")
        ]
        listing = mirror.remote("ls-remote", "--refs", "origin", *patterns)
        if listing.returncode != 0:
            return found, "upstream could not be asked for it"
        listed = {
            line.partition("\t")[2] for line in listing.stdout.splitlines()
        }
        for name in unknown:
            found[name] = next(
                (
                    Ref(candidate)
                    for candidate in (
                        f"refs/tags/{name}",
                        f"refs/heads/{name}",
                    )
                    if candidate in listed
                ),
                None,
            )
    return found, None


# --------------------------------------------------------------------------
# fetch
# --------------------------------------------------------------------------


def fetch(
    url: str,
    requests: Sequence[str],
    depth: int | None,
    *,
    cloned: bool = False,
) -> Report:
    """`git mirror fetch <url> [<refspec>...] [--depth <n>]`: make the
    mirror hold every branch and tag of upstream, with no refspec, or else
    each one named, creating it if missing. Raises ValueError for a request
    that names no ref, and Failure for what fails the whole mirror; a ref
    that cannot be had is an outcome, not a failure."""
    wanted = [parse(request) for request in requests]
    mirror = mirror_of(url)
    ensure_root()
    with mirror.locked("exclusive"):
        mirror.upgrade()
        if not requests:
            return fetch_full(mirror, cloned=cloned)
        return fetch_refs(mirror, list(requests), wanted, depth)


def fetch_full(mirror: Mirror, *, cloned: bool = False) -> Report:
    """Make the mirror full and bring it up to date, under its lock. A
    partial mirror is promoted, and marked full only once the fetch has
    made its history whole."""
    if not mirror.exists():
        mirror.create("full", None)
    match mirror.profile():
        case "partial":
            mirror.promote()
            refresh_full(mirror)
            mirror.promoted()
        case "full":
            refresh_full(mirror)
        case _:
            message = f"{mirror.ident}: not a mirror git-mirror made"
            raise Failure(message)
    mirror.mark(cloned=cloned)
    return Report(mirror)


def refresh_full(mirror: Mirror) -> None:
    """Fetch a full mirror's branches and tags, pruning what upstream no
    longer has, and deepening a mirror that was partial. On success, every
    branch and tag it holds is one upstream holds, at the same object."""
    deepen = ["--unshallow"] if mirror.shallow() else []
    fetched = mirror.remote(
        "fetch",
        *quiet(),
        "--prune",
        "--prune-tags",
        "--no-write-fetch-head",
        *deepen,
        "origin",
    )
    if fetched.returncode != 0:
        message = f"{mirror.ident}: could not fetch from upstream"
        raise Failure(message)


def commit_of(mirror: Mirror, ref: Ref) -> str | None:
    """The commit a ref the mirror holds comes down to: a tag's peeled."""
    if ref.kind == "commit":
        return ref.name
    return output("rev-parse", f"{ref.local}^{{commit}}", repo=mirror.path)


def fetch_refs(
    mirror: Mirror,
    requests: list[str],
    wanted: list[Ref | str],
    depth: int | None,
) -> Report:
    """Make the mirror hold each ref asked for, under its lock."""
    if not mirror.exists():
        # SHA-256 only when the request making it names a SHA-256 commit.
        forms = {want.format for want in wanted if isinstance(want, Ref)}
        form = "sha256" if "sha256" in forms else "sha1"
        mirror.create("partial", depth, form)
    profile = mirror.profile()
    if profile is None:
        message = f"{mirror.ident}: not a mirror git-mirror made"
        raise Failure(message)

    # A mirror keeps the depth it was made with. One deeper, or full, serves
    # a shallower request; one shallower cannot serve a deeper one.
    held_depth = mirror.depth() if profile == "partial" else None
    if depth is not None and held_depth is not None and held_depth < depth:
        message = (
            f"{mirror.ident}: a mirror of depth {held_depth} cannot serve"
            f" --depth {depth}"
        )
        raise Failure(message)
    # What the request needs of each ref's history.
    needed = depth if depth is not None else held_depth

    names = [want for want in wanted if isinstance(want, str)]
    resolved, unasked = resolve(mirror, names) if names else ({}, None)
    refs = [
        want if isinstance(want, Ref) else resolved.get(want)
        for want in wanted
    ]
    form = mirror.object_format()
    foreign = {ref for ref in refs if ref and ref.format not in (None, form)}
    report = Report(mirror)
    errors: list[str] = []

    def ready(ref: Ref) -> bool:
        """Whether the mirror holds `ref`, with the history it needs."""
        if not mirror.holds(ref):
            return False
        commit = commit_of(mirror, ref)
        return commit is not None and mirror.deep_enough(commit, needed)

    # A ref held already, with the history the request needs, makes no
    # connection: a tag or a branch moves only on a refresh. A full mirror
    # refreshes for a tag or branch it lacks; a commit, and anything a
    # partial mirror lacks, or holds too shallow, is fetched by itself, at
    # the mirror's depth, a commit into INCOMING until verified.
    lacked = sorted({ref for ref in refs if ref and ref not in foreign})
    lacked = [ref for ref in lacked if not ready(ref)]
    missing = lacked
    if profile == "full" and any(ref.kind != "commit" for ref in missing):
        refresh_full(mirror)
        missing = [ref for ref in missing if not ready(ref)]
    to_fetch = [
        ref for ref in missing if profile == "partial" or ref.kind == "commit"
    ]
    try:
        if to_fetch:
            errors += fetch_each(mirror, to_fetch, held_depth)
        for request, ref in zip(requests, refs, strict=True):
            report.outcomes.append(
                outcome(mirror, request, ref, ref in lacked, unasked, ready)
            )
    finally:
        mirror.clear_incoming()

    mirror.mark(
        o.ref for o in report.outcomes if o.ref and o.status != "missing"
    )
    if not report.ok:
        # Git's own reasons, held back while another way could succeed.
        sys.stderr.write("".join(errors))
    return report


def outcome(
    mirror: Mirror,
    request: str,
    ref: Ref | None,
    fetched: bool,
    unasked: str | None,
    ready: Callable[[Ref], bool],
) -> Outcome:
    """What became of one ref a request named, once fetched if need be. A
    commit is kept under COMMITS only now, verified as one with all its
    checkout needs and the history asked for."""
    if ref is None:
        reason = unasked or "upstream has no such tag or branch"
        return Outcome(request, None, "missing", None, reason)
    form = mirror.object_format()
    if ref.format not in (None, form):
        names = {"sha1": "SHA-1", "sha256": "SHA-256"}
        held, asked = names.get(form, form), names.get(ref.format, ref.format)
        reason = f"a {held} mirror holds no {asked} commit"
        return Outcome(request, ref, "missing", None, reason)
    oid = mirror.holds(ref)
    if oid is None or not ready(ref):
        reason = f"could not fetch {ref.kind} {ref.name} from upstream"
        return Outcome(request, ref, "missing", None, reason)
    if ref.kind == "commit" and not mirror.keep(oid):
        reason = f"could not keep commit {oid}"
        return Outcome(request, ref, "missing", None, reason)
    return Outcome(request, ref, "fetched" if fetched else "held", oid)


def fetch_each(
    mirror: Mirror, refs: list[Ref], depth: int | None
) -> list[str]:
    """Fetch the refs in one fetch, or, since one that upstream refuses
    fails the whole fetch, each alone should that fail. Returns Git's
    errors. --no-prune, as a full mirror's fetch.prune would otherwise
    apply, and fetch.pruneTags with it, to every tag."""
    args = [
        "fetch",
        *quiet(),
        *(["--depth", str(depth)] if depth is not None else []),
        "--no-tags",
        "--no-prune",
        "--no-write-fetch-head",
        "origin",
    ]
    fetched = mirror.remote(
        *args, *(r.refspec for r in refs), hold_errors=True
    )
    errors = [fetched.stderr]
    if fetched.returncode != 0 and len(refs) > 1:
        for ref in refs:
            alone = mirror.remote(*args, ref.refspec, hold_errors=True)
            errors.append(alone.stderr)
    return errors


# --------------------------------------------------------------------------
# fetch --all
# --------------------------------------------------------------------------


@dataclass
class Refresh:
    """What `fetch --all` did to one mirror."""

    mirror: Mirror
    moved: list[Ref] = field(default_factory=list)
    error: str | None = None


def fetch_all() -> list[Refresh]:
    """`git mirror fetch --all`: bring every mirror up to date. A full
    mirror is fetched and pruned. A partial one fetches each tag and branch
    that upstream has moved, at its depth, found in one listing, so that a
    mirror with none makes no fetch, and one upstream has deleted is left
    as it is, for cleanup to keep. A commit never moves. A refresh is no
    request, and records none."""
    reports: list[Refresh] = []
    for mirror in mirrors():
        report = Refresh(mirror)
        reports.append(report)
        try:
            with mirror.locked("exclusive"):
                mirror.upgrade()
                match mirror.profile():
                    case "full":
                        refresh_full(mirror)
                    case "partial":
                        report.moved = refresh_partial(mirror)
                    case _:
                        pass  # not one git-mirror made: leave it be
        except Failure as failure:
            report.error = str(failure)
    return reports


def refresh_partial(mirror: Mirror) -> list[Ref]:
    """Fetch each tag and branch of a partial mirror that upstream moved."""
    held = {
        ref: oid for ref, oid in mirror.held().items() if ref.kind != "commit"
    }
    if not held:
        return []
    # --refs: the tag object of an annotated tag, which is what the
    # mirror's ref holds, not the commit it peels to.
    listing = mirror.remote(
        "ls-remote", "--refs", "origin", *(ref.name for ref in sorted(held))
    )
    if listing.returncode != 0:
        message = f"{mirror.ident}: could not list upstream's refs"
        raise Failure(message)
    upstream: dict[Ref, str] = {}
    for line in listing.stdout.splitlines():
        oid, _, name = line.partition("\t")
        upstream[Ref(name)] = oid
    # ls-remote matches patterns by their tail: only the mirror's own refs.
    moved = sorted(
        ref for ref, oid in held.items() if upstream.get(ref, oid) != oid
    )
    if not moved:
        return []
    errors = fetch_each(mirror, moved, mirror.depth())
    if any(mirror.holds(ref) == held[ref] for ref in moved):
        sys.stderr.write("".join(errors))
        names = " ".join(ref.name for ref in moved)
        message = f"{mirror.ident}: could not fetch {names}"
        raise Failure(message)
    return moved


# --------------------------------------------------------------------------
# clone
# --------------------------------------------------------------------------


def clone(url: str, target: str | None, options: Sequence[str]) -> int:
    """`git mirror clone <url> [<dir>] [-- <git-clone-option>...]`: fetch
    into the mirror, best effort, then clone <url> borrowing the mirror's
    objects and copying them in. Returns git clone's status."""
    where = [target] if target else []
    plain = ["clone", *options, "--", url, *where]

    # No identity: an ordinary clone, as though git-mirror were not here.
    if identity(url) is None:
        return git(*plain).returncode

    # Bring the mirror up to date first, best effort: a failure here, from
    # an unwritable cache to a refused key, only means fewer local objects.
    mirror = mirror_of(url)
    try:
        fetch(url, [], None, cloned=True)
    except Failure as failure:
        process.warn("git-mirror", str(failure))
        process.warn(
            "git-mirror", f"{mirror.ident}: cloning without a fresh mirror"
        )

    # Clone under the mirror's shared lock, so that no refresh or cleanup
    # prunes an object while the clone is reading it.
    #
    # --reference-if-able borrows the mirror's objects when it exists, and
    # clones normally when it does not. --dissociate then copies the
    # borrowed objects into the clone and drops its objects/info/alternates,
    # so the clone owns everything and shares no file with the mirror. The
    # clone's remote is <url>, never the mirror. A partial mirror, which a
    # failed fetch can leave, is not offered: it may be shallow.
    if mirror.exists() and mirror.profile() == "full":
        reference = ["--reference-if-able", str(mirror.path), "--dissociate"]
        argv = ["clone", *reference, *options, "--", url, *where]
        try:
            with mirror.locked("shared"):
                if git(*argv).returncode == 0:
                    return 0
        except Failure as failure:
            process.warn("git-mirror", str(failure))
        # Clone again with no mirror at all, unless the clone itself made
        # its target, in which case its own error is the one that matters.
        if target and Path(target).exists():
            return 1
        process.warn(
            "git-mirror", f"{mirror.ident}: cloning without the mirror"
        )
    return git(*plain).returncode
