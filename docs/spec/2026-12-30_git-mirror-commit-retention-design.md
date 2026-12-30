---
ctime: 2026-12-30
mtime: 2026-12-30
spdx: GPL-3.0-only
title: Git Mirror Commit Retention Design
description: >-
  How git-mirror keeps the exact commits that locks name, through moved tags,
  refreshes and prunes, and evicts them only once upstream still serves them;
  and its port from Bash to Python.
tags:
  - dotfiles
  - git
  - cache
  - specification
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/docs/spec/2026-12-30_git-mirror-commit-retention-design.md
   -
   -->

# Git Mirror Commit Retention Design

Status: implemented, 2026-12-30, for
[#20](https://github.com/chewygumxx/dotfiles/issues/20). It extends the
[mirror cache design](./2026-12-26_git-mirror-cache-design.md), whose
principles stand. Where this document and the script's annotations differ,
the script wins.

## Problem

Two worktrees can need different commits behind the same tag. For
`chewygumxx/.github@v1`, dotfiles' lock named `4c39927d` and
shared-config's `0cd4f731`. A `pinned` mirror held only what each tag
pointed at when last fetched, at depth 1, and the timer's refresh brought a
moved tag forward, so the commit an older lock names could be missing, or
become unreachable and be pruned. A restore at that lock then went back to
upstream, every time.

## Requests by Commit

```sh
git mirror fetch [--pinned] --commit <url> <commit>[@<ref>]...
```

- Each `<commit>` is a full commit ID, SHA-1's or SHA-256's. An abbreviated
  ID or a name is refused before anything is fetched: a request is for one
  commit, never for whatever a name points at now. Tag requests keep their
  own form, without `--commit`.
- `<ref>`, after an `@`, is a hint: `refs/tags/<tag>` or
  `refs/heads/<branch>`, spelt out so that a tag and a branch of one name
  never meet.
- `--pinned` chooses the profile of a mirror the request creates; an
  existing mirror keeps its own.
- On success, the mirror's path is printed on standard output; diagnostics
  go to standard error. Rewriting the consumer's URL to the mirror is left
  to the consumer, as before.

Under the mirror's exclusive lock, for each commit:

1. **Held.** The commit, its tree, every tree under that and the blob of
   every file are present (`git cat-file -t`, then `git rev-list --objects`
   over its tree). It is kept, and no connection is made.
2. **Missing.** The missing commits are fetched by their IDs, in one fetch,
   each straight into the ref that keeps it: at depth 1 in a `pinned`
   mirror, and without a depth in a `full` one, so that a full mirror's
   history stays whole. Should that fetch fail, since one refused ID fails
   it all, each is fetched alone. `--no-prune` keeps a full mirror's
   `fetch.prune` and `fetch.pruneTags` from applying to every tag.
3. **Refused.** A server speaking only protocol v0 refuses an ID it does
   not advertise, such as the commit of an annotated tag. The hints of the
   commits still missing are then fetched, into no ref at all, and a hint
   serves only if it brought the very commit asked for. A tag that has
   moved on brings a later commit, and that commit is never kept in the
   place of the one asked for.
4. **Miss.** A commit still missing fails the request: Git's own errors,
   held back until then, are shown, one warning names each commit, and no
   path is printed. The commits that were had are kept all the same.

Every commit held is kept under `refs/git-mirror/commits/<id>`, and its use
is recorded as `mirror-commit.<id>.used`, beside `mirror.used`.

## Retention

`refs/git-mirror/commits/` lies outside every refspec a refresh fetches into
or prunes: a `full` mirror's `refs/heads/*` and `refs/tags/*`, and a
`pinned` mirror's tags. A tag that moves on, or a branch that goes, takes no
kept commit with it, and `git gc` keeps what those refs reach. Nothing is
pushed from a mirror (`remote.origin.pushurl` is invalid), so neither are
these refs.

One mirror per identity serves every lock: in the case above, one `pinned`
mirror of `chewygumxx/.github` keeps both `4c39927d` and `0cd4f731`, while
its tag `v1` follows upstream.

A reader fetches a kept commit from the mirror by its ID over `file://`,
which uses the pack transport and makes no hardlink. The commit is a ref's
tip, so even a protocol v0 reader may ask for it. What a reader fetched it
owns: deleting the cache leaves its checkout whole.

## Eviction

The 90-day policy is unchanged, and extends to kept commits in both
profiles:

- **A kept commit** unused for 90 days goes once upstream serves it again,
  asked for by its ID alone: fetched at depth 1, its tree filtered
  (`--filter=tree:0`) where the server allows, into a scratch repository
  under the cache's root that is thrown away after. One probe per commit,
  so a commit upstream has lost keeps no other.
- **A `pinned` mirror** goes once it holds neither a tag nor a kept commit.
  Before, a mirror with no tag went at once, though it kept commits.
- **A `full` mirror** unused for 90 days goes once a pruning refresh
  succeeds and every commit it keeps is confirmed: by a branch or tag that
  holds it, which upstream then holds too, or else by a probe. One still in
  use loses only its kept commits unused for 90 days.
- **Nothing is confirmed** by a refusal, an unreachable remote or a refused
  key. What upstream cannot confirm is kept, reported, and tried again on
  the next run.
- **`--dry-run`** lists the commits it would remove, `once confirmed`, and
  asks upstream nothing about them.

### Readers After the Path Is Printed

`fetch` records each commit's use under the same exclusive lock that
eviction takes, before it prints the path. Eviction therefore either runs
first, when `fetch` waits for it and then fetches anew what it removed, or
runs after, and finds the commit used within 90 days. A consumer's
`file://` read after `fetch` returns is thus safe for 90 days without
holding any lock.

## Python

`git-mirror` was ported from Bash to Python first, as a change of its own
whose tests ran against both implementations, before any of the above. It
keeps the chezmoi path, the commands, the cache layout and records, the
timeouts and the clone fallback, and runs under the service's `PATH` of
`~/.local/bin`, `/usr/local/bin` and `/usr/bin`. It needs Python 3.12 or
later, and nothing beyond its standard library.

- Every command runs as a list of arguments; locks are `fcntl.flock`.
- A network command has `BatchMode`, a `ConnectTimeout` and a 300-second
  limit, and runs in a process group of its own, stopped whole on its time
  limit, as `timeout(1)` stopped it.
- Every command inherits the locks held, as a child of `flock(1)` did, so
  a command still running when git-mirror is killed keeps the mirror locked
  until it ends. `SIGTERM` and `SIGHUP` stop the running command and release
  the locks.
- `GIT_DIR` and the other variables that would point a command at the
  caller's repository are dropped, so a Git hook that runs git-mirror cannot
  have it write to that repository.

The `python` hk step lints and formats it with Ruff, and `python-types`
checks its types with ty, both configured in `.config/`.

## Tests

`mise run test:git-mirror` runs the harness, which installs the script into
a sandbox's `~/.local/bin` and runs `git mirror`. `test:git-mirror:commit`
covers requests by commit: a hit with no connection, a fetch at depth 1, a
full mirror's depth, a refused ID with and without a serving hint, a miss,
refused requests, concurrent fetches and readers, and interruption by
`SIGTERM` and `SIGKILL`. It seeds a shallow mirror at one commit, fetches
an earlier one, moves the tag, refreshes, prunes and disconnects upstream,
then checks both out with independent readers, warm requests making no
connection, and deletes the cache under the checkouts.
`test:git-mirror:evict` covers the eviction above, a mirror with no tag, a
dry run, and a request that meets an eviction. `test:git-mirror:service`
runs the unit's commands with its `PATH`.

## Out of Scope

- **The consumer.** `cgxx-vendir`'s restore at the lock's commits, which
  would ask for them with `--commit`, is
  [shared-config#148](https://github.com/chewygumxx/shared-config/issues/148).
- **Deepening along a hint.** A hint is fetched at the mirror's depth, so
  in a `pinned` mirror it serves only a commit at its tip.
- **Keeping a moved tag's old commit** without a request for it: a tag
  request still follows the tag.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
