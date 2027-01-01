---
ctime: 2027-01-02
mtime: 2027-01-02
spdx: GPL-3.0-only
title: Vendor Archives
description: >-
  Moving vendor/ from vendir's checkouts to GitHub archives that chezmoi
  restores, isolated from personal dotfiles, and the consumer test that
  checks the installed package.
tags:
  - dotfiles
  - vendor
  - chezmoi
  - report
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/docs/report/2027-01-02_vendor-archives.md
   -
   -->

# Vendor Archives

Date: 2027-01-02, for
[#25](https://github.com/chewygumxx/dotfiles/issues/25) and
[shared-config#177](https://github.com/chewygumxx/shared-config/issues/177).
Tested through the installed `@chewygumxx/vendir-config` 0.5.1, from
`@chewygumxx/build-config` 0.4.3, with chezmoi 2.74.1. Before, this
repository selected vendir-config 0.3.1.

## What Changed

`vendor/` no longer comes from vendir. The committed
`.config/vendor.lock.toml` records, for each source that `package.json`
and the packages declare, the commit its ref resolved to and the URL,
SHA-256 and size of that commit's GitHub archive. Setup restores
`vendor/` from the lock with chezmoi, which runs with an empty
configuration of its own, its own source, state and `HOME`, and scripts
excluded. It shares only the archive cache in `~/.cache/cgxx-vendir/`,
which every worktree uses. `mise run vendir` updates the lock and then
restores.

The migration kept each commit that `.config/vendir.lock.yml` recorded.
The first 0.5.0 lock, `.config/vendor/.chezmoiexternal.toml`, was hidden
by this repository's `vendor/` ignore, which matches at any depth. 0.5.1
moved the lock, and `.gitignore` now ignores only `/vendor/`.

## The Consumer Test

`tests/vendor.test.mts`, as `mise run test:vendor`, drives the installed
package's CLI and setup command. A loopback server counts requests. The
fixture lock names the committed lock's `chezmoi` (`v{version}`),
`emmylua-analyzer-rust` (`{version}`) and hk (declared by a package).

- **Check.** `cgxx-vendir check` passes on the committed lock under a
  synthetic global mise configuration that pins other versions. A global
  configuration does not leak into the lock.
- **Restore.** Two disposable worktrees share one download of each
  archive. The second restores with the server stopped, making no
  request. Every request but to loopback goes through a dead proxy. Both
  trees match `git archive` of the locked commit, modes and links
  included.
- **Isolation.** chezmoi's personal configuration and source in `HOME`
  are unchanged afterwards, and chezmoi creates no cache or state of its
  own there. The worktree's lock is left as it was.
- **Setup and opt-out.** The installed `setup:vendir` command restores.
  `CGXX_VENDIR_SYNC=0` skips it.
- **Failures.** A truncated download, and a corrupt cache with the host
  unreachable, each fail the restore. Both keep the last good tree and
  leave no staging directory. The other worktree is untouched.

## Costs

- For the eight sources shared-config vendored both ways, a worktree's
  trees take 207 MB, where vendir's checkouts took 371 MB, 164 MB of it
  their `.git/` directories. The shared cache holds each archive once:
  68 MB for shared-config's nine.
- A warm restore of hk (1,451 entries) takes 0.2 s, and of mise (6,259
  entries) 0.9 s. A directory whose entry is unchanged is skipped.

Before 0.5.1, chezmoi's safe mode fsynced every file. The same warm
restores then took 6.5 s and 28 s on ext4.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
