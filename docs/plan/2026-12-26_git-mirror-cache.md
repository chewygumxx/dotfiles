---
ctime: 2026-12-26
mtime: 2026-12-26
spdx: GPL-3.0-only
title: Git Mirror Cache Implementation Plan
description: >-
  Task-by-task implementation of the git mirror cache: the git-mirror Bash
  script, its tests, its daily timer, and cgxx-vendir serving vendor/ from it.
tags:
  - dotfiles
  - git
  - cache
  - implementation
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/docs/plan/2026-12-26_git-mirror-cache.md
   -
   -->

# Git Mirror Cache Implementation Plan

> **For agentic workers:** Steps use checkbox (`- [ ]`) syntax for
> tracking. Tasks 1 to 5 are in this repository; Task 6 is in
> `~/dev/shared-config`, and Task 7 back here once it is released.

**Goal:** Clones under `~/dev/` and the `vendor/` of every new worktree take
their objects from `~/.cache/git/mirror/` where it can, and behave exactly as
they do now where it cannot.

**Architecture:** One Bash script, `git-mirror`, owns the cache: identity,
creation, fetching, cloning, absorbing and eviction. A user timer refreshes
and evicts. `cgxx-vendir` asks it for each source's tag and, when the mirror
holds it, rewrites that source's URL to the mirror for vendir alone.

**Tech Stack:** Bash 5, Git 2.98, util-linux `flock`, coreutils `timeout`,
systemd 262 user units, vendir 0.47.0, Bun's test runner.

**Spec:** `docs/spec/2026-12-26_git-mirror-cache-design.md`

## Global Constraints

- The cache is never a dependency: every consumer succeeds or fails as it
  would with no mirror. A mirror failure is a warning on standard error.
- No hardlinks: `clone` always passes `--dissociate`; vendir is pointed at a
  `file://` URL, never a bare path.
- Every network fetch is over SSH with `BatchMode=yes` and
  `ConnectTimeout=10`, under `timeout 300`.
- Nothing is written to the global Git config.
- `git-mirror` is Bash, `set -euo pipefail`, annotated: a header stating the
  purpose, the layout and each command; a comment on every function stating
  its contract; a comment on every non-obvious Git invocation stating why.
  ShellCheck and shfmt do not cover `home/`, but run both on it by hand.
- Never `chezmoi apply` against the real home: use the `chezmoi-sandbox`
  skill.
- New files copy a sibling's header. Commits are Conventional Commits,
  header at most 50 characters; scopes `git`, `systemd`, `vendir` (in
  shared-config).

## File Map

| File                                                        | Task |
| ----------------------------------------------------------- | ---- |
| `home/dot_cache/.chezmoiignore`                             | 1    |
| `home/dot_local/bin/executable_git-mirror`                  | 2, 3 |
| `tests/git-mirror/*.test.mts`, `harness.mts`, `tasks.toml`  | 2, 3 |
| `home/dot_config/systemd/user/git-mirror.{service,timer}`   | 4    |
| `home/dot_config/systemd/user/timers.target.wants/symlink_git-mirror.timer` | 4 |
| `home/.chezmoiignore` (chewytele section)                   | 4    |
| `docs/wiki/decisions.md`                                    | 5    |
| shared-config `packages/vendir-config/{vendir.js,test.js,README.md,skills/}` | 6 |
| `package.json`, `bun.lock`, `skills-lock.json`              | 7    |

## Testing Without the Network

The tests never reach a host. Each runs with its own `XDG_CACHE_HOME` and
`HOME` in a temporary root, the user's Git configuration shut out, and
fixture upstreams as bare repositories at `$root/upstream/<host>/<path>.git`.
`GIT_SSH_COMMAND` names a stand-in `ssh`, which logs each connection and
runs the `git-upload-pack` Git asks for on the fixture its address names.
So the script, and the clones it makes, run unmodified against real
addresses such as `git@github.com:o/r.git`, and a test asserts that no
connection was made by reading the log. Eviction tests age a use by writing
an old `mirror.used` into a mirror's config. No test-only switch goes into
the script.

(First planned as an `insteadOf` rewrite of the SSH addresses, which would
also have rewritten the address a consumer clones from.)

### Task 1: Ignore the cache in chezmoi

- [x] Add `git/` to the "Ignored Everywhere" list of
  `home/dot_cache/.chezmoiignore`, in order.
- [x] Commit: `feat(git): Leave the git cache unmanaged`.

### Task 2: `git-mirror`: identity, creation, fetch, clone

- [x] Write the test harness and tests first, in `tests/git-mirror/`:
  - `identity.test.mts`: every row of the spec's identity table, the
    `insteadOf` expansion, each host's segment count, and the rejections
    (local path, `file://`, unknown host, `..`, empty segment) printing
    nothing and exiting 1.
  - `fetch.test.mts`: `--pinned` creates a bare mirror with no fetch
    refspec, `mirror.profile = pinned`, an invalid `pushurl`, and the tag at
    depth 1; a second request for that tag makes no fetch (the upstream
    deleted between the two still succeeds); `full` fetches heads and tags
    and prunes; `CACHEDIR.TAG` exists; `mirror.used` and `mirror.<t>.used`
    are set; two concurrent fetches both succeed.
  - `clone.test.mts`: the clone's `origin` is the given URL, it has no
    `objects/info/alternates`, no object file shares an inode with the
    mirror, and with the cache root unwritable it still clones from the
    upstream with a warning.
  - `tests/git-mirror/tasks.toml`: `test:git-mirror:<part>` per file, and
    `test:git-mirror` depending on them, tagged
    `covers:home/dot_local/bin/executable_git-mirror`.
- [x] Write `executable_git-mirror` until they pass: `path`, `fetch`,
  `clone`, with `flock` on a lock file under `.locks/` in the root, apart
  from the mirrors, so removing a mirror never removes a lock in use.
- [x] Run `mise run test:git-mirror`, then ShellCheck and shfmt on the
  script.
- [x] Commit: `feat(git): Add git-mirror`, with a body naming the spec.

### Task 3: `git-mirror`: absorb, refresh, evict

- [x] Tests first:
  - `absorb.test.mts`: from a clone with an unpushed local branch and tag,
    the mirror gains `refs/remotes/origin/*` as branches and neither the
    branch nor the tag; no network is used (the upstream is removed first).
  - `refresh.test.mts`: every `full` mirror is fetched and no `pinned` one;
    `mirror.used` is unchanged.
  - `evict.test.mts`: a `pinned` tag older than 90 days goes when upstream
    has it at the same oid, and stays when upstream moved or lost it; a
    `pinned` mirror left with no tag is removed; a `full` mirror older than
    90 days goes after a successful fetch and stays when the upstream is
    unreachable; `--dry-run` removes nothing and prints what it would.
- [x] Implement until they pass, then ShellCheck and shfmt.
- [x] Commit: `feat(git): Absorb, refresh and evict mirrors`.

### Task 4: Daily timer on chewytop

- [x] `git-mirror.service` (`Type=oneshot`, `GIT_TERMINAL_PROMPT=0`,
  `ExecStart` of `refresh` then `evict`, `Nice=10`,
  `IOSchedulingClass=idle`) and `git-mirror.timer` (`OnCalendar=daily`,
  `Persistent=true`, `RandomizedDelaySec=1h`), headers copied from
  `h2t-checkpoint.*`.
- [x] `timers.target.wants/symlink_git-mirror.timer` holding
  `../git-mirror.timer`.
- [x] List all three under the chewytele section of `home/.chezmoiignore`.
- [x] `mise run test:chezmoi`, then a sandbox apply for both hosts with the
  `chezmoi-sandbox` skill; `systemd-analyze --user verify` on the units.
- [x] Commit: `feat(systemd): Refresh and evict git mirrors daily`.

### Task 5: Record the decision

- [x] Add a "Git Mirror Cache" subject to `docs/wiki/decisions.md` with one
  entry, in that page's fields, for the cache depended on by nothing and
  evicted only once confirmed upstream. The choices were the user's, stated
  in conversation on 2026-12-26 and recorded in the spec's Resolved
  Questions; cite the spec and this plan.
- [x] `mise run test:docs`; commit: `docs(git): Record the mirror cache`.

### Task 6: `cgxx-vendir` serves `vendor/` from the mirror (shared-config)

- [x] Tests first, in `packages/vendir-config/test.js`, with a stand-in
  `git-mirror` on `PATH` that records its arguments and answers from files:
  - no `git-mirror` on `PATH`, or `CGXX_VENDIR_MIRROR=0`: vendir's
    environment carries no `GIT_CONFIG_*`;
  - for each git source, `git-mirror fetch --pinned <url> <ref>` is run;
  - a source whose fetch succeeds gets
    `url.file://<path>.insteadOf = <url>`, numbered from any
    `GIT_CONFIG_COUNT` already in the environment; one whose fetch fails
    gets none, and the sync still runs.
- [x] Implement in `vendir.js`: a `mirrors(sources)` step before `run`,
  passing `env` to `spawnSync` for vendir only.
- [x] Document it in the package's README and skill: the opt-in, the
  switch, and that the lock is unaffected.
- [x] That repository's checks, then commit:
  `feat(vendir): Serve sources from git-mirror`.
- [x] Release by that repository's runbook: `@chewygumxx/vendir-config`
  0.3.0, in `@chewygumxx/build-config` 0.3.5 (#129).
- [x] Also, in that package: vendir's own source, which it pinned but did
  not declare, and a full sync when `vendor/` lacks a source's checkout,
  where vendir's lazy sync failed with "Lazy content missing" in every
  fresh worktree.

### Task 7: Adopt the release here

- [x] Bump `@chewygumxx/vendir-config` in `package.json`, `mise run install`,
  then `mise run skills` if its skill changed; commit the lock files.
- [x] Verify end to end: with `vendor/` removed, `mise run vendir` twice. The
  first fills the `pinned` mirrors over SSH; the second, with HTTPS sent to a
  dead proxy, still syncs and leaves `.config/vendir.lock.yml` unchanged.
- [x] `mise run check --all`; commit:
  `chore: Serve vendor/ from the git mirrors`.
- [x] Verified 2026-12-26: the first sync filled seven `pinned` mirrors
  over SSH (121 MB) in 68 s; the second, with `vendor/` removed and HTTPS
  sent to a dead proxy, synced from them in 5 s, the lock unchanged and
  every tree identical outside `.git`.

## Review Focus

1. A consumer must never fail because of the cache: an unwritable root, a
   corrupt mirror, a held lock or a refused key all fall back.
2. Identity: the same repository by every address maps to one path, and an
   address that only looks like a supported host maps to none.
3. Eviction must never remove what upstream cannot give back.
4. No inode is shared between a mirror and anything else.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
