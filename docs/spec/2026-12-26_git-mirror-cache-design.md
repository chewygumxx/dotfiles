---
ctime: 2026-12-26
mtime: 2026-12-26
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

Status: draft, 2026-12-26. The open questions at the end are unresolved; the
implementation plan follows once they are.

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

## Location and Layout

```text
${XDG_CACHE_HOME:-$HOME/.cache}/git/mirror/
├── CACHEDIR.TAG
└── <host>/<path>.git/
```

For example, `github.com/jdx/mise.git`, `gitlab.com/group/sub/repo.git` and
`git.sr.ht/~user/repo.git`. `<path>` keeps as many segments as the address
has, so GitLab's nested groups and sourcehut's `~user` need no special case.

The tool writes `CACHEDIR.TAG` when it creates the root, so restic and borg
skip the tree with `--exclude-caches`. chezmoi manages nothing in it:
`home/dot_cache/.chezmoiignore` lists `git/`.

Only the tool needs the root, and the timer and vendir reach it through the
tool (`git mirror path`), so no variable joins the environment registry.

## Repository Identity

The tool first expands the address with `git ls-remote --get-url <url>`, so
any `url.<base>.insteadOf` shorthand resolves as Git itself would. It then:

1. Accepts the scp-like form `[user@]host:path` and the `ssh`, `https`,
   `http` and `git` URL schemes. A local path or a `file://` URL gets no
   mirror: the consumer proceeds without one.
2. Drops the scheme, the user and any password, the port, the query and the
   fragment.
3. Lowercases the host.
4. Removes a trailing `/`, then a trailing `.git`.
5. Lowercases the path on hosts known to match names case-insensitively,
   initially `github.com`.
6. Rejects an empty path, an empty segment, `.` or `..`.

| Address                                   | Mirror                 |
| ----------------------------------------- | ---------------------- |
| `git@github.com:jdx/mise.git`             | `github.com/jdx/mise.git` |
| `https://github.com/jdx/mise`             | `github.com/jdx/mise.git` |
| `ssh://git@github.com:22/JDX/Mise.git/`   | `github.com/jdx/mise.git` |
| `ssh://git@example.org:2222/team/app.git` | `example.org/team/app.git` |
| `https://example.org/team/app.git`        | `example.org/team/app.git` |

The port is not part of a repository's identity: one host commonly serves
the same repository over SSH on one port and HTTPS on another. Dropping it
also keeps `:` out of every path. Two different Git servers on one host,
told apart only by port, would share a mirror; that is accepted.

## Mirror Contents

A mirror is created with `git init --bare` and an `origin` whose fetch
refspecs the tool sets explicitly. It is not `git clone --mirror`, which
fetches `+refs/*:refs/*` (all of GitHub's `refs/pull/*` included) and sets
`remote.origin.mirror`, so that a push from it would force every ref
upstream. Two profiles:

| Profile  | For                              | Refspecs                                  |
| -------- | -------------------------------- | ----------------------------------------- |
| `full`   | Own repositories, `~/dev/` ones  | `+refs/heads/*:refs/heads/*` and tags     |
| `pinned` | Vendored tools and dependencies  | One `+refs/tags/<t>:refs/tags/<t>` each   |

A `pinned` mirror accumulates: each request for a ref it lacks adds that
ref's refspec, so `jdx/mise` holds exactly the tags some project has asked
for, such as each `min_version` that `cgxx-vendir` vendored.

Every mirror also sets, in its own config, never the global one:

- `remote.origin.pushurl` to an invalid URL, so nothing can push from it;
- `fetch.prune = true` and `fetch.pruneTags = true`, for the `full` profile.

Since nothing depends on a mirror, it is pruned and garbage collected freely.

## Interface

`git-mirror`, in `home/dot_local/bin/`, so Git runs it as `git mirror`:

| Command                                   | Does                                  |
| ----------------------------------------- | ------------------------------------- |
| `git mirror path <url>`                   | Prints the mirror's path              |
| `git mirror fetch <url> [<ref>...]`       | Creates it if missing, adds the refs, fetches |
| `git mirror fetch --all`                  | Fetches every mirror, for the timer   |
| `git mirror clone <url> [<dir>] [<arg>...]` | `fetch`, then a clone from it       |
| `git mirror absorb <dir>`                 | Copies a local clone's objects in     |

`clone` runs, after a best-effort `fetch`:

```sh
git clone --reference-if-able "$mirror" --dissociate "$@" "$url" "$dir"
```

`--reference-if-able` falls back to a plain clone when the mirror is
missing. `--dissociate` repacks the borrowed objects into the new clone and
removes its `objects/info/alternates`, so the clone owns every object and no
hardlink is made. The remote of the clone is the URL given, never the mirror.

`absorb` fetches a clone's branches and tags into its mirror without the
network, ahead of removing the clone. It is a cache seed, not a backup: an
unpushed commit absorbed into a mirror is lost with the cache.

Every fetch holds an `flock` on the mirror, so a timer and a clone never
fetch into one at once. A failure of the mirror is reported on standard error
and never fails the consumer.

## Consumers

### vendir

vendir has no option to borrow objects; it fetches into a temporary
repository and copies the tree into `vendor/`. Before `vendir sync`,
`cgxx-vendir` would run `git mirror fetch <url> <ref>` for each source, then
pass, for each mirror that now holds its ref, a URL rewrite in vendir's
environment only:

```sh
GIT_CONFIG_COUNT=1
GIT_CONFIG_KEY_0="url.file://$mirror.insteadOf"
GIT_CONFIG_VALUE_0="$url"
```

vendir's depth-1 fetch is then served locally. `file://` uses the pack
transport, so it makes no hardlinks, and vendir copies the tree out, so
`vendor/` depends on nothing. `.config/vendir.lock.yml` records the commit
and tag, not the URL, so it does not change. A source whose mirror lacks the
ref gets no rewrite and fetches from GitHub as before. CI has no `git-mirror`
and behaves as it does now.

The change belongs in `@chewygumxx/vendir-config`, opt-in where `git-mirror`
is on `PATH`, rather than in a task here that replaces the shipped one.

### `~/dev/`

`git mirror clone` replaces `git clone` for anything that may be cloned
again. `full` is the profile for these.

### Later

`__plugin_clone` in Zsh, chezmoi's `git-repo` externals (through
`clone.args`), and agents' throwaway clones could follow. Worktrees already
share one object store, so Worktrunk itself gains nothing.

## Refreshing

A user timer and service, `git-mirror.timer` and `git-mirror.service`, run
`git mirror fetch --all` on chewytop. `git maintenance register` is not used:
it writes `maintenance.repo` into the global config, which chezmoi manages,
and `git maintenance start` writes its own units into
`~/.config/systemd/user/`.

The service never prompts: it sets `GIT_TERMINAL_PROMPT=0` and an SSH command
with `BatchMode=yes`, so a mirror that needs an interactive credential is
skipped and reported, not left waiting.

## Out of Scope

- **chewytele**: Termux has no systemd and little storage. Deferred.
- **Git LFS** objects and **submodules**: a mirror holds neither.
- **Isolation between agents' worktrees**, which share one object store and
  one set of refs, is a separate question.
- **The SSH agent**: reverting Proton Pass's to OpenSSH's is in
  [the todo list](./../todo.md).

## Open Questions

1. **History of `pinned` mirrors.** Depth 1 at each tag, enough for vendir,
   or the full history behind them? Recommended: depth 1.
2. **Which URL a mirror fetches from**, when it is reached by several.
   Recommended: HTTPS for a public repository, so the timer needs no agent,
   and the first address given otherwise.
3. **Eviction.** Nothing removes a mirror, or a tag no project pins any
   longer. Recommended: record each ref's last request in the mirror's config
   and drop what has gone unrequested for 90 days.
4. **Case-insensitive hosts** beyond `github.com`: GitLab, Codeberg?
5. **Language of `git-mirror`.** POSIX `sh`, like the other scripts in
   `home/dot_local/bin/`, or Zsh? Recommended: `sh`.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
