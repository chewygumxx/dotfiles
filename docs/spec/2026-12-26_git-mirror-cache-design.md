---
ctime: 2026-12-26
mtime: 2026-12-31
spdx: GPL-3.0-only
title: Git Mirror Cache Design
description: >-
  A cache of bare Git repositories under XDG_CACHE_HOME that supplies objects
  to clones and vendored sources, keyed by a repository's identity rather than
  its URL, and depended on by nothing.
tags:
  - dotfiles
  - git
  - cache
  - specification
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/docs/spec/2026-12-26_git-mirror-cache-design.md
   -
   -->

# Git Mirror Cache Design

Status: implemented, 2026-12-26, by the
[implementation plan](./../plan/2026-12-26_git-mirror-cache.md), with
`cgxx-vendir`'s use of it in `@chewygumxx/vendir-config` 0.3.0. Ported
from Bash to Python, with no change of interface or behaviour, on
2026-12-30 ([#20](https://github.com/chewygumxx/dotfiles/issues/20)),
then made, on 2026-12-31, the `git-mirror` command of the repository's
`dotfiles` package, which uv installs as a tool, its source in
`src/dotfiles/git_mirror/`. Its interface, below, is replaced by the
[CLI and commit retention design](./2026-12-31_git-mirror-cli-design.md),
which keeps the commits that locks name. Where this document and the
source's annotations differ, the source wins.

## Intent

The same repositories are downloaded from GitHub again and again:

- **Worktree provisioning.** Worktrunk's `pre-start` hook runs
  `mise install`, whose setup runs `cgxx-vendir sync`. vendir clones six tool
  repositories (chezmoi, emmylua-analyzer-rust, hk, mise, usage, worktrunk)
  into `vendor/` at their pinned tags, depth 1. The worktree is removed on
  merge, `vendor/` with it, and the next worktree fetches all six again.
- **Re-cloning under `~/dev/`.** `~/dev/` should hold only the few
  repositories in active use by a human or an agent. A repository pushed and
  then removed from it should come back quickly, and from local objects, when
  it is next cloned.
- **Seeding from a local clone.** A repository already on disk, about to be
  removed, can hand its objects to the cache without any network at all.

## Principles

- **A cache, nothing more.** No repository, worktree or vendored tree may
  depend on a mirror after the operation that used it. Deleting
  `git/mirror/`, or any mirror in it, at any time costs only bandwidth. Every
  consumer succeeds or fails exactly as it would with no mirror present.
- **Objects only.** A mirror is bare, has no checkout, and is never worked
  in. It exists to supply objects; nothing but its own tool reads its refs.
- **No hardlinks.** No clone shares an inode with a mirror.
- **One identity, one mirror.** Every spelling of a repository's address
  resolves to the same mirror.
- **Nothing lost on eviction.** A mirror, or a ref in one, is removed only
  once its content is confirmed to remain available upstream.

## Location and Layout

```text
${XDG_CACHE_HOME:-$HOME/.cache}/git/mirror/
├── CACHEDIR.TAG
└── <host>/<path>.git/
```

For example `github.com/jdx/mise.git`, `gitlab.com/group/sub/repo.git` and
`gist.github.com/<id>.git`. `<path>` keeps as many segments as the address
has, so GitLab's nested groups need no special case.

The tool writes `CACHEDIR.TAG` when it creates the root, so restic and borg
skip the tree with `--exclude-caches`. chezmoi manages nothing in it:
`home/dot_cache/.chezmoiignore` lists `git/`.

Only the tool needs the root, and the timer and vendir reach it through the
tool (`git mirror path`), so no variable joins the environment registry.

## Hosts

Four hosts are provided for. Any other address gets no mirror, and its
consumer proceeds as though the tool were absent.

| Host              | Path                 | SSH address                       |
| ----------------- | -------------------- | --------------------------------- |
| `github.com`      | `<owner>/<repo>`     | `git@github.com:<path>.git`       |
| `gist.github.com` | `<id>`               | `git@gist.github.com:<path>.git`  |
| `gitlab.com`      | `<group>/.../<repo>` | `git@gitlab.com:<path>.git`       |
| `codeberg.org`    | `<owner>/<repo>`     | `git@codeberg.org:<path>.git`     |

All four match owner, group and repository names case-insensitively, and a
gist's identifier is lowercase hexadecimal, so the whole path is lowercased.
A gist's web address, `gist.github.com/<user>/<id>`, drops the user.

## Repository Identity

The tool first expands the address with `git ls-remote --get-url <url>`, so
any `url.<base>.insteadOf` shorthand resolves as Git itself would. It then:

1. Accepts the scp-like form `[user@]host:path` and the `ssh`, `https`,
   `http` and `git` URL schemes. A local path or a `file://` URL gets no
   mirror.
2. Drops the scheme, the user and any password, the port, the query and the
   fragment.
3. Lowercases the host, and gives up unless it is one of the four above.
4. Removes a trailing `/`, then a trailing `.git`, and lowercases the path.
5. Rejects an empty path, an empty segment, `.` or `..`, and a path of the
   wrong number of segments for its host (two on GitHub and Codeberg, one on
   Gist once a user is dropped, two or more on GitLab).

| Address                                     | Mirror                     |
| ------------------------------------------- | -------------------------- |
| `git@github.com:jdx/mise.git`               | `github.com/jdx/mise.git`  |
| `https://github.com/jdx/mise`               | `github.com/jdx/mise.git`  |
| `ssh://git@github.com:22/JDX/Mise.git/`     | `github.com/jdx/mise.git`  |
| `https://gist.github.com/someone/0123abcd`  | `gist.github.com/0123abcd.git` |
| `git@gitlab.com:group/sub/repo.git`         | `gitlab.com/group/sub/repo.git` |

The port is not part of a repository's identity: one host commonly serves
the same repository over SSH on one port and HTTPS on another. Dropping it
also keeps `:` out of every path.

## Transport

Every mirror fetches over SSH, from the SSH address of its host's row above,
whichever address it was reached by. A consumer's own clone keeps the address
it was given.

The SSH key must therefore be in a running agent. While the Proton Pass
agent asks for approval on each use, a fetch may wait on a person; the
[todo list](./../todo.md) carries its reversion. Every fetch the tool makes
sets `BatchMode=yes` and a `ConnectTimeout`, and runs under a time limit, so
that a fetch with no usable key fails instead of hanging.

## Mirror Contents

A mirror is created with `git init --bare` and an `origin` whose fetch
refspecs the tool sets explicitly. It is not `git clone --mirror`, which
fetches `+refs/*:refs/*` (all of GitHub's `refs/pull/*` included) and sets
`remote.origin.mirror`, so that a push from it would force every ref
upstream. A mirror has one of two profiles, recorded as `mirror.profile` in
its own config:

| Profile  | For                              | Refs                                  |
| -------- | -------------------------------- | ------------------------------------- |
| `full`   | Own repositories, `~/dev/` ones  | All branches and tags, full history   |
| `pinned` | DevTool repositories             | Each release tag ever pulled, depth 1 |

A `pinned` mirror has no fetch refspec. Each request for a tag it lacks runs
`git fetch --depth 1 origin +refs/tags/<t>:refs/tags/<t>`, so `jdx/mise`
holds exactly the tags some project has asked for, such as each
`min_version` that `cgxx-vendir` vendored. A request for a tag the mirror
holds touches no network. Most release tags never move, but a floating one,
such as GitHub Actions' `v5`, follows each release, so the timer's refresh
lists a `pinned` mirror's tags upstream and fetches, at depth 1, those that
have moved. (First specified as never refreshed; found on 2026-12-26, when
shared-config's `jdx/mise-action` `v5` and `chewygumxx/.github` `v1` had
both moved since its lock.)

A `full` mirror fetches `+refs/heads/*:refs/heads/*` and
`+refs/tags/*:refs/tags/*`, with `fetch.prune` and `fetch.pruneTags`.

Every mirror sets `remote.origin.pushurl` to an invalid URL, so nothing can
push from it. All of this lives in the mirror's own config, never the global
one. Since nothing depends on a mirror, it is garbage collected freely.

## Eviction

A mirror unused for 90 days is removed, and so is a `pinned` mirror's tag
unused for 90 days, but each only once its content is confirmed upstream.

**Use** is a consumer's request: a `fetch` or `clone` naming the mirror, or,
for a `pinned` mirror, naming the tag. The timer's refresh is not use. The
tool records each as a Unix time in the mirror's config, `mirror.used` and,
per tag, `mirror.<t>.used`. A mirror whose record is missing counts as used
when it was created.

**Confirmation:**

- A `pinned` tag is confirmed when `git ls-remote origin refs/tags/<t>`
  reports the oid the mirror holds. The tag is deleted, and a `pinned`
  mirror left with no tags is removed.
- A `full` mirror is confirmed by a successful pruning fetch: afterwards
  every ref it holds is one upstream holds at the same oid.
- An unreachable remote, a refused key or a differing oid confirms nothing.
  The mirror is kept and the failure reported, and the next run tries again.

This makes `absorb` safe to evict: it takes only what the clone records of
its remote, never a local branch.

## Interface

`git-mirror`, a Bash script in `home/dot_local/bin/`, so Git runs it as
`git mirror`. It is annotated throughout for a later reader.

| Command                                     | Does                                          |
| ------------------------------------------- | --------------------------------------------- |
| `git mirror path <url>`                     | Prints the mirror's path                      |
| `git mirror fetch [--pinned] <url> [<tag>...]` | Creates it if missing; fetches the tags or refreshes |
| `git mirror clone <url> [<dir>] [<arg>...]` | `fetch`, then a clone from it                 |
| `git mirror absorb <dir>`                   | Copies a local clone's view of its remote in  |
| `git mirror refresh`                        | Fetches `full` mirrors, and moved `pinned` tags |
| `git mirror evict [--dry-run]`              | Removes what is unused and confirmed upstream |

`--pinned` creates a mirror as `pinned`; a mirror created otherwise is
`full`. A mirror keeps the profile it was created with.

`clone` runs, after a best-effort `fetch`:

```sh
git clone --reference-if-able "$mirror" --dissociate "$@" "$url" "$dir"
```

`--reference-if-able` falls back to a plain clone when the mirror is
missing. `--dissociate` repacks the borrowed objects into the new clone and
removes its `objects/info/alternates`, so the clone owns every object and no
hardlink is made. The remote of the clone is the URL given, never the
mirror. A `pinned` mirror is shallow, and is not offered as a reference.

`absorb` fetches, from a local clone and without the network, its
`refs/remotes/origin/*` as the mirror's branches. Its local branches and tags
stay out, so the mirror holds nothing the remote lacked when the clone last
fetched; the next refresh brings the tags. `absorb` is a cache seed, never a
backup.

Every operation on a mirror holds an `flock` on it, so the timer and a
consumer never work in one at once. A failure of the mirror is reported on
standard error and never fails the consumer.

## Consumers

### vendir

vendir has no option to borrow objects. With vendir 0.47.0 and a source of
`depth: 1`, it runs, in a temporary directory:

```sh
git init
git remote add origin <url>
git config remote.origin.tagOpt --tags
git fetch origin --depth 1
git -c advice.detachedHead=false checkout <ref>
git submodule update --init --recursive
```

then copies the tree into `vendor/`. `cgxx-vendir` would run
`git mirror fetch --pinned <url> <tag>` for each source, then pass, for each
mirror that now holds its tag, a URL rewrite in vendir's environment only:

```sh
GIT_CONFIG_COUNT=1
GIT_CONFIG_KEY_0="url.file://$mirror.insteadOf"
GIT_CONFIG_VALUE_0="$url"
```

Verified on 2026-12-26 against a `pinned` mirror of `jdx/hk` holding only
`v2.14.0`, with every HTTPS connection sent to a dead proxy:

- with the rewrite, vendir synced `vendor/hk` and wrote the same lock entry
  (`sha` `7beec88a9b…`, tag `v2.14.0`) as from GitHub;
- without it, `git fetch` failed on the proxy, so nothing came from GitHub;
- for a tag the mirror lacked, the `checkout` failed. The rewrite must only
  be passed for a mirror that holds its tag.

`tagOpt --tags` fetches every tag the remote has. From GitHub that is every
tag of the repository, depth 1; from a mirror only the tags it holds, so a
mirror is the cheaper remote, and eviction keeps it so. The mirror's `HEAD`
names no branch, which vendir does not need. `file://` uses the pack
transport, so it makes no hardlinks. `.config/vendir.lock.yml` records the
commit and tag, not the URL, so it does not change.

The change belongs in `@chewygumxx/vendir-config`, opt-in where `git-mirror`
is on `PATH`. CI has none, and behaves as it does now.

### `~/dev/`

`git mirror clone` replaces `git clone` for anything that may be cloned
again, and `git mirror absorb` precedes removing one.

### Later

`__plugin_clone` in Zsh, chezmoi's `git-repo` externals (through
`clone.args`), and agents' throwaway clones could follow. Worktrees already
share one object store, so Worktrunk itself gains nothing.

## Timer

`git-mirror.service` and `git-mirror.timer`, user units on chewytop, run
`git mirror refresh`, then `git mirror evict`, once a day, persistent across
downtime. `git maintenance register` is not used: it writes
`maintenance.repo` into the global config, which chezmoi manages, and
`git maintenance start` writes its own units into `~/.config/systemd/user/`.
The service sets `GIT_TERMINAL_PROMPT=0`.

## Out of Scope

- **chewytele**: Termux has no systemd and little storage. Deferred.
- **Other hosts** than the four, which may be added to the table later.
- **Eviction by storage use**, or any frecency model: age alone, for now.
- **Git LFS** objects and **submodules**: a mirror holds neither.
- **Isolation between agents' worktrees**, which share one object store and
  one set of refs, is a separate question.
- **The SSH agent**: reverting Proton Pass's to OpenSSH's is in the todo
  list.

## Resolved Questions

1. A DevTool mirror holds only the release tags ever pulled, each at depth 1.
2. Every mirror fetches over SSH.
3. Eviction is by 90 days of disuse, and only of content confirmed upstream.
4. The hosts are GitHub, GitHub Gist, GitLab and Codeberg.
5. `git-mirror` is Bash, annotated.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
