---
ctime: 2026-12-31
mtime: 2027-01-02
spdx: GPL-3.0-only
title: Git Mirror CLI and Commit Retention Design
description: >-
  git-mirror's command line as click defines it: fetch by refspec, full or
  partial mirrors, commits kept through every refresh, cleanup confirmed
  upstream, list, info, and JSON output; and its man page.
tags:
  - dotfiles
  - git
  - cache
  - specification
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/docs/spec/2026-12-31_git-mirror-cli-design.md
   -
   -->

# Git Mirror CLI and Commit Retention Design

Status: implemented, 2026-12-31, for
[#20](https://github.com/chewygumxx/dotfiles/issues/20). It extends the
[mirror cache design](./2026-12-26_git-mirror-cache-design.md), whose
principles stand, and replaces its interface. git-mirror(1), generated from
the commands themselves, is the reference; where this document and the
source's annotations differ, the source wins.

## Problem

Two worktrees can need different commits behind the same tag. For
`chewygumxx/.github@v1`, dotfiles' lock named `4c39927d` and
shared-config's `0cd4f731`. A `pinned` mirror held only what each tag
pointed at when last fetched, at depth 1, and the timer's refresh brought a
moved tag forward, so the commit an older lock names could be missing, or
become unreachable and be pruned. A restore at that lock went back to
upstream, every time.

The interface had grown as the Bash script's had: `--pinned`, then
`--commit` with `<commit>@<ref>` hints, a `path` command, `refresh` and
`evict`, and the path alone on standard output for a consumer to read.

## Commands

```text
git mirror fetch [<options>] <url> [<refspec>...] [--depth <n>]
git mirror fetch [<options>] --all
git mirror clone [<options>] <url> [<dir>] [-- <git-clone-option>...]
git mirror list [<options>]
git mirror info [<options>] <url> [<refspec>...]
git mirror cleanup [<options>] [<url>...] [--[no-]dry-run] [--[no-]force]
```

Every flag pair is Git's `--[no-]<x>`; `fetch` and `cleanup` take
`--[no-]quiet` and `--[no-]verbose`, and git-mirror itself `--version`. `-h` prints each
command's help. Git answers `git mirror --help` itself, with
`git help mirror`, which shows the man page and never runs git-mirror, so
`dotfiles.manpage` generates git-mirror(1) from the same click commands;
chezmoi deploys it to `~/.local/share/man/man1/`, and the `python-man`
step fails a change that leaves it out of date. click, not typer, defines
them: typer now depends on pydantic, whose compiled core has no Android
build, and git-mirror runs on Termux.

### fetch

With no refspec, the mirror is **full**: every branch and tag of upstream,
at full history, pruned as upstream prunes them, as `git clone` needs. With
refspecs, a mirror the request makes is **partial**, holding only the refs
asked for, at `--depth`. A partial mirror becomes full, deepened, on a
request with no refspec or a clone; no mirror becomes partial again. It is
marked full only once the fetch has left it unshallow: an interrupted or
failed promotion, or one upstream cannot complete because it has lost a
kept commit's history, leaves it partial at its depth, and the next
request for a full mirror takes the promotion up again.

Each refspec names one ref, never a destination:

- a tag or a branch, as `refs/tags/<tag>` or `refs/heads/<branch>`;
- a bare name, resolved as `git fetch` resolves one: a tag before a
  branch, as the mirror holds it, or else as upstream lists it;
- a commit, by its full ID, SHA-1's or SHA-256's.

A mirror's object format is SHA-1, whatever the user's
`init.defaultObjectFormat`, unless the request that makes it names a
SHA-256 commit; a commit ID of the other format is reported missing, never
fetched. An abbreviated ID is only a name, and a refspec with a `:`, a `+` or a `^`,
or a ref neither a tag nor a branch, is a usage error. Hints are gone:
every host provided for serves a commit by its ID over protocol v2, and one
that refuses, as an old server does an ID it does not advertise, only
leaves the commit missing.

`--depth` is the depth of the partial mirror a request makes. An existing
mirror keeps its own: one deeper, or full, serves a shallower request, and
one shallower fails a deeper one. `--depth` without a refspec is a usage
error, as a full mirror has full history.

Under the mirror's exclusive lock, each ref held already, with the
history the request needs, makes no connection: a tag or a branch moves
only on `fetch --all`, and a commit, with all its checkout needs present,
never moves. The history a request needs is its `--depth`, or else the
mirror's: a held ref with a shallow boundary closer than that, as a commit
at the edge of a shallow mirror has, is fetched again at the mirror's
depth, so that a reader gets what upstream would have given it. A full mirror refreshes
for a tag or branch it lacks. Everything else missing is fetched by itself,
in one fetch, at the mirror's depth, a commit by its ID alone, into
`refs/git-mirror/incoming/`, where it waits until verified as a commit
with all its checkout needs and the history asked for; only then is it
kept, and the incoming refs are always dropped, so that an object by ID
that is no commit, such as an annotated tag's, never leaves a ref. Should
that fetch fail, as one refused ID fails it all, each is fetched alone. `--no-prune` keeps a full mirror's
`fetch.prune` and `fetch.pruneTags` out of it. A ref still missing fails
the request, with Git's own errors, held back until then, and is never
replaced by another.

`fetch --all` brings every mirror up to date: a full one fetched and
pruned, a partial one fetching each tag and branch that one listing shows
upstream moved. It takes no URL, refspec or depth, and is no request.

### clone

`clone` fetches into the mirror, best effort, as a full mirror, records
the clone, then runs `git clone --reference-if-able <mirror> --dissociate`
under the mirror's shared lock, falling back on a plain clone, as before.

### list and info

`list` shows every mirror, and `info` one, which may not exist yet: its
path, profile, depth, creation, last fetch and last clone, and each ref it
holds with its object and last request; with refspecs, only those. Neither
reaches upstream. `info` replaces `path`. `absorb` is gone: it wrote a
local clone's view of its remote into a mirror's branches, which a partial
mirror's reader, such as vendir over `file://`, would then trust.

## Output

`fetch`, `list`, `info` and `cleanup` print text for a person, which may
change. `--json` prints one JSON document, with `"version": 1` and `"ok"`,
written on a failure too, with an `"error"`, so that a caller learns which
refs failed. A fetch's document carries the mirror's path and, per ref,
the request, the ref, its kind, `held`, `fetched` or `missing`, the object
and the reason. `--porcelain` prints records of `<key> <value>` lines,
apart by an empty one, and `-z` ends each line with a NUL instead and each
record with another. Both are documented as ill-advised, kept only for a
caller that cannot parse JSON: every value is an untyped string, an absent
one `-`, and without `-z` a newline in one breaks the format. Diagnostics
go to standard error. Rewriting a consumer's URL to the mirror is left to
the consumer.

## Records

A mirror's own config records `mirror.layout` (`2`), `mirror.profile`
(`full` or `partial`), a partial mirror's `mirror.depth`,
`mirror.created`, `mirror.fetched`, `mirror.cloned`, and per ref
`mirror-ref.<ref>.used`, keyed by `refs/tags/<tag>`, `refs/heads/<branch>`
or a commit's ID. A commit is kept under `refs/git-mirror/commits/<id>`,
outside every refspec a refresh fetches into or prunes, and, as nothing is
pushed from a mirror, never pushed. One mirror per identity serves every
lock: one partial mirror of `chewygumxx/.github` keeps both `4c39927d`
and `0cd4f731`, while its tag `v1` follows upstream.

A mirror of an earlier git-mirror is upgraded in place under its lock: a
`pinned` one becomes partial at depth 1, each `mirror.<tag>.used` its
`mirror-ref` record. Every reader reads the earlier layout too, so that a
dry run upgrades nothing and changes no byte. A reader fetches a kept commit by its ID over
`file://`; the commit is a ref's tip, so even a protocol v0 reader may ask
for it, and what it fetched it owns.

## Cleanup

What a mirror holds unasked for 90 days, by `fetch` or `clone`, goes once
upstream confirms it: a tag or branch listed at the object held, in one
listing, or else any ref served again by its ID alone, fetched at depth 1,
its trees filtered where the server allows, into a scratch repository
under the cache's root that is thrown away after. This confirms the commit
behind a tag that has moved on. A refusal, an unreachable remote or a
refused key confirms nothing: the ref is kept, reported, and tried again
on the next run. A partial mirror left with no ref goes too; a full mirror
unasked for goes once a pruning fetch succeeds and each commit it keeps is
held by a branch or tag, or else served again. `--dry-run` asks upstream
nothing, and `--force` removes the mirrors named, or every mirror,
outright, asking neither age nor upstream, as `rm --force` would, but
never a repository git-mirror did not make: a mirror is a bare repository
in a `<name>.git` directory with a profile, and a checkout's `.git` is
none. A failed listing of a mirror's refs, as on a damaged `packed-refs`,
is a failure, with Git's error shown and the mirror kept: only a listing
that succeeded may let a mirror go for holding nothing. A mirror not there
is skipped before its lock is taken, and every lock is made inside a
private cache root.

A request records its use under the exclusive lock cleanup takes, before
it reports. Cleanup therefore runs first, and the request fetches anew
what it removed, or after, and finds the request's refs used: a path a
request reported stays safe to read for 90 days.

## Out of Scope

- **The consumer.** `cgxx-vendir`, which still runs
  `git-mirror fetch --pinned`, must ask by commit, with `--json`; until
  then it gets no mirror and fetches from upstream, as it does without
  git-mirror. Its restore at the lock's commits is
  [shared-config#148](https://github.com/chewygumxx/shared-config/issues/148).
- **Keeping a moved tag's old commit** without a request for it: a tag
  still follows the tag.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
