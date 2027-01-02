# vim:set expandtab shiftwidth=4 filetype=python:
# SPDX-License-Identifier: (0BSD OR CC0-1.0)

#
#
# ~chewygumxx/dotfiles.git
# ::: :/src/dotfiles/git_mirror/cleanup.py
#
#

"""`git mirror cleanup`: removing what has gone unasked for too long, and
only once upstream is confirmed to still have it.

A ref unasked for in MAX_AGE goes once upstream confirms it: a tag or a
branch listed at the object the mirror holds, or else any ref served again
by its ID alone (see Mirror.upstream_has), which confirms the commit behind
a tag that has moved on. A refusal, an unreachable remote or a refused key
confirms nothing: the ref is kept, and the next run tries again. A partial
mirror left with no ref goes too. A full mirror unasked for in MAX_AGE goes
after a pruning fetch, once each commit it keeps is held by a branch or tag,
which upstream then holds as well, or else served again. --force removes
what it is pointed at outright, asking nothing.

Every request records its use under the lock cleanup takes, before it
prints a path. Cleanup therefore either runs first, and the request then
fetches anew what it removed, or after, and finds the request's refs used:
a path a request printed stays safe to read for MAX_AGE.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal

from dotfiles.git_mirror.fetching import mirror_of, refresh_full
from dotfiles.git_mirror.store import (
    MAX_AGE,
    NOW,
    Failure,
    Mirror,
    Ref,
    mirrors,
)

type Verb = Literal["removed", "would remove", "kept"]


@dataclass
class Action:
    """What cleanup did, or would do, to a mirror or one of its refs."""

    mirror: Mirror
    ref: Ref | None
    verb: Verb
    reason: str | None = None


def stale(when: int) -> bool:
    return NOW - when > MAX_AGE


def cleanup(
    urls: Sequence[str], *, dry_run: bool, force: bool
) -> tuple[list[Action], list[str]]:
    """Clean up the mirrors of `urls`, or every mirror. Returns what was
    done and what failed, as messages."""
    actions: list[Action] = []
    failures: list[str] = []
    targets: list[Mirror] = []
    for url in urls:
        try:
            targets.append(mirror_of(url))
        except Failure as failure:
            failures.append(str(failure))
    if not urls:
        targets = mirrors()
    for mirror in targets:
        # A mirror not there is not locked for, which would make the cache's
        # directories for it; under the lock it is looked for again, as
        # another process may have removed it since.
        if not mirror.exists():
            continue
        try:
            with mirror.locked("exclusive"):
                if not mirror.exists():
                    continue
                # A repository git-mirror did not make is never touched,
                # --force or not.
                if mirror.profile() is None:
                    if force:
                        reason = "not a mirror git-mirror made"
                        actions.append(Action(mirror, None, "kept", reason))
                    continue
                if force:
                    actions += remove(mirror, dry_run, "forced")
                    continue
                # A dry run reads an earlier git-mirror's layout as it is.
                if not dry_run:
                    mirror.upgrade()
                match mirror.profile():
                    case "full":
                        actions += clean_full(mirror, dry_run)
                    case "partial":
                        actions += clean_partial(mirror, dry_run)
                    case _:
                        pass  # not one git-mirror made: leave it be
        except Failure as failure:
            failures.append(str(failure))
    return actions, failures


def remove(mirror: Mirror, dry_run: bool, reason: str | None) -> list[Action]:
    if dry_run:
        return [Action(mirror, None, "would remove", reason)]
    mirror.remove()
    return [Action(mirror, None, "removed", reason)]


def clean_full(mirror: Mirror, dry_run: bool) -> list[Action]:
    """A full mirror unasked for goes once refreshed and its commits
    confirmed; one asked for loses only its commits unasked for."""
    if not stale(mirror.last_request()):
        actions = clean_refs(mirror, dry_run, commits_only=True)
        if not dry_run and any(a.verb == "removed" for a in actions):
            mirror.gc()
        return actions
    if dry_run:
        return remove(mirror, dry_run, "once refreshed and confirmed")
    try:
        refresh_full(mirror)
    except Failure:
        reason = "upstream could not confirm it"
        return [Action(mirror, None, "kept", reason)]
    unconfirmed = [
        Action(mirror, ref, "kept", "upstream could not confirm it")
        for ref, oid in sorted(mirror.held().items())
        if ref.kind == "commit"
        and not mirror.reachable(oid)
        and not mirror.upstream_has(oid)
    ]
    if unconfirmed:
        return unconfirmed
    return remove(mirror, dry_run, None)


def clean_partial(mirror: Mirror, dry_run: bool) -> list[Action]:
    """A partial mirror's refs unasked for go once confirmed, and the
    mirror with them once it holds none."""
    actions = clean_refs(mirror, dry_run, commits_only=False)
    if dry_run:
        if not mirror.held():
            actions += remove(mirror, dry_run, None)
        return actions
    if not mirror.held():
        return actions + remove(mirror, dry_run, None)
    if any(a.verb == "removed" for a in actions):
        mirror.gc()
    return actions


def clean_refs(
    mirror: Mirror, dry_run: bool, *, commits_only: bool
) -> list[Action]:
    """Remove each ref unasked for that upstream confirms. A dry run asks
    upstream nothing."""
    held = mirror.held()
    uses = mirror.uses()
    fallback = mirror.last_request()
    unused = {
        ref: oid
        for ref, oid in sorted(held.items())
        if (ref.kind == "commit" or not commits_only)
        and stale(uses.get(ref) or fallback)
    }
    # A record of a ref no longer held is dropped.
    for ref in uses:
        if ref not in held and not dry_run:
            mirror.forget(ref)
    if dry_run:
        return [
            Action(mirror, ref, "would remove", "once confirmed")
            for ref in unused
        ]

    # Tags and branches upstream lists at the objects held are confirmed
    # in one round trip; --refs leaves out the peeled `^{}` lines, so an
    # annotated tag is compared by its tag object, which is what the
    # mirror's ref holds. Whatever else is unused is asked for by its ID.
    named = [ref.name for ref in unused if ref.kind != "commit"]
    listed: dict[str, str] = {}
    if named:
        listing = mirror.remote("ls-remote", "--refs", "origin", *named)
        if listing.returncode == 0:
            for line in listing.stdout.splitlines():
                oid, _, name = line.partition("\t")
                listed[name] = oid

    actions: list[Action] = []
    for ref, oid in unused.items():
        confirmed = listed.get(ref.name) == oid or mirror.upstream_has(oid)
        if not confirmed:
            reason = "upstream could not confirm it"
            actions.append(Action(mirror, ref, "kept", reason))
        elif mirror.drop(ref, oid):
            actions.append(Action(mirror, ref, "removed"))
        else:
            actions.append(Action(mirror, ref, "kept", "could not remove it"))
    return actions
