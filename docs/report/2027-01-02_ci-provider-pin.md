---
ctime: 2027-01-02
mtime: 2027-01-02
spdx: GPL-3.0-only
title: CI Provider Pin
description: >-
  Pinning CI's two reusable workflows to one reviewed commit of
  chewygumxx/.github, what that fixes, and the moving references the
  provider still carries.
tags:
  - dotfiles
  - ci
  - github-actions
  - report
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/docs/report/2027-01-02_ci-provider-pin.md
   -
   -->

# CI Provider Pin

Date: 2027-01-02, for
[#26](https://github.com/chewygumxx/dotfiles/issues/26). The provider is
[chewygumxx/.github](https://github.com/chewygumxx/.github) at release
v1.3.1.

## What the Caller Controls

`.github/workflows/ci.yaml` calls two reusable workflows at job level,
`standard.yaml` and `lint.yaml`. GitHub's workflow lockfile covers the
actions a repository's own workflows use, and leaves a job's `uses` to its
caller, so the caller alone decides which provider revision runs. Both
called `@v1`, a tag that has moved with each of the nine releases since
v1.0.0, most recently on 2026-12-29. `.config/vendir.lock.yml` recorded `4c39927d`, v1.2.0, for
`v1`: a past source selection, not what ran.

## The Pin

- **Release**: v1.3.1, the latest, published 2026-12-29, a lightweight tag
  on `9f4409148a6f95122823416936b614f9ddd6dd6d`, `chore: release 1.3.1
  (#28)`. GitHub reports the commit's signature verified, and `v1` points
  at the same commit.
- **Both calls** name that full ID, with `# v1.3.1` after it, so that
  Dependabot and a reader see the release. `needs.standard.outputs.sha`
  remains the revision of dotfiles that `lint.yaml` checks.
- **Dependabot**: the weekly `github-actions` update already treats both
  calls as one dependency, `chewygumxx/.github`, and updates a full-ID pin
  with a version comment to the next release's commit. A `ci-provider`
  group makes one pull request of them explicitly. Should the two diverge,
  `grep -c 9f44091 .github/workflows/ci.yaml` no longer gives 2; update
  both by hand, to one commit, in one change.
- **Reverting** the change restores the two `@v1` calls: nothing else
  depends on the pin.
- **Permissions and secrets** are unchanged: the jobs keep their own
  `permissions`, and the metadata secret still passes only as before.

## Exercised

- **A same-repository pull request**: this change's own, whose CI ran the
  pinned pair, header sync included.
- **The main branch**: the merge's push run.
- **A fork's pull request**: not run, for want of a second account. The
  pin changes nothing a fork reaches: `header-sync` is false for one by
  the caller's own condition, GitHub passes a fork no secrets, and the
  called workflows and their permissions are the same.

## What the Provider Still Moves

Pinning the caller pins `standard.yaml` and `lint.yaml` themselves. What
they call is pinned only as far as the provider pins it, and at v1.3.1
that is by tag throughout:

| Reference at v1.3.1                                   | From                              |
| ----------------------------------------------------- | --------------------------------- |
| `chewygumxx/.github/.github/workflows/*.yaml@v1`      | `standard.yaml`: five nested calls |
| `chewygumxx/.github/actions/sync-headers@v1`          | `sync-header-metadata.yaml`       |
| `chewygumxx/.github/actions/lint-*@v1`, `detect@v1`   | `lint-format.yaml`                |
| `actions/checkout@v7`, `actions/cache@v6`             | throughout                        |
| `jdx/mise-action@v5`                                  | `lint.yaml`, `commitlint.yaml`    |
| `stefanzweifel/git-auto-commit-action@v7`             | `sync-header-metadata.yaml`       |
| `actions/create-github-app-token@v3`                  | `sync-repo-metadata.yaml`         |
| `chewygumxx/sync-repo-metadata@v2`                    | `sync-repo-metadata.yaml`         |

So a caller pinned at `9f44091` still runs whatever `v1` of the nested
workflows and the provider's own actions is. Two provider changes would
close this, and belong to chewygumxx/.github, not here:

1. **Nested workflows** by the same-commit form, `./.github/workflows/...`
   without `@ref`, which GitHub documents as resolving from the same
   commit as the calling workflow; a provider branch should confirm that
   it holds for a nested call from another repository before relying on
   it. The provider's `self-test.yaml` already calls three workflows that
   way, from its own repository.
2. **Actions** by full commit ID, its own included, with an
   `.github/workflows/actions.lock` in the provider recording them, which
   [shared-config#180](https://github.com/chewygumxx/shared-config/issues/180)
   trials for shared-config.

## Vendored Source

`vendor/chewygumxx-github` was synced at `4c39927d`, v1.2.0, four releases
behind what CI now runs. vendir is being retired for
[shared-config#177](https://github.com/chewygumxx/shared-config/issues/177);
its replacement should take this source's revision from the CI pin rather
than from `v1`, so that the tree an agent reads is the one CI runs, and a
reviewer sees a stale one as a diff.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
