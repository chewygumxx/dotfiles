---
ctime: 2026-12-10
mtime: 2026-12-10
spdx: GPL-3.0-only
title: nvim-config Reintegration Implementation Plan
description: >-
  Task by task: the history merge, the chezmoi layout, the write-back of
  run-time state, pruning, the checks and tests, the toolchain and the docs.
tags:
  - dotfiles
  - chezmoi
  - nvim
  - implementation
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/docs/plan/2026-12-10_nvim-config-reintegration.md
   -
   -->

# nvim-config Reintegration Implementation Plan

**Spec:** `docs/spec/2026-12-10_nvim-config-reintegration-design.md`

## Constraints

- Work on `chore/reintegrate-nvim`, in its own worktree. Never
  `chezmoi apply` against the real home: use the `chezmoi-sandbox` skill.
- Commit granularly; scope `nvim` for the configuration, unscoped `build`,
  `ci` and `test` for the repository's tooling.
- Until the `lua` step excludes the Neovim tree, a commit touching its Lua
  fails the pre-commit hook, so the hk steps come first after the merge.
- The baseline before the merge: 831 mini.test cases pass, and LuaLS,
  selene, luafmt, ts_query_ls and the generators report nothing.

## Tasks

- [ ] **Scope and exemption.** Add the `nvim` scope; skip messages with
      the exact `Imported-from` trailer.
- [ ] **Records.** This plan and its spec, in the record index.
- [ ] **History.** Rewrite nvim-config's `main` in a scratch clone with
      `git filter-repo`: subdirectory, LFS pointer to object, trailer.
      Check that each trailer names an original commit with the same
      subject, and that no LFS pointer is left. Merge it.
- [ ] **LFS.** Drop the LFS line from the nested `.gitattributes`.
- [ ] **Checks.** Pin the checks' tools; add the hk steps `nvim`,
      `nvim-queries`, `nvim-types` and `nvim-docs`; exclude the tree from
      the `lua` step, and `lazy-lock.json` from Prettier.
- [ ] **Tooling.** Remove nvim-config's own tooling files; cut the nested
      `.gitignore`, `.gitattributes` and `.editorconfig` down.
- [ ] **Toolchain.** Move the editor toolchain to
      `home/dot_config/mise/conf.d/nvim.toml`, dropping the superseded
      global entries.
- [ ] **Deployment.** Remove the external; add `.chezmoiignore`.
- [ ] **Write-back.** `util.checkout` and its template, used by the
      lockfile, `'spellfile'` and the markdownlint fallback; tests;
      regenerate `docs/` and `doc/`.
- [ ] **Pruning.** The `.chezmoiremove` template, and the
      `run_before_retire-nvim-checkout` script with its test.
- [ ] **Tests.** `test:nvim` and its runner; the chezmoi check's Neovim
      expectations.
- [ ] **Headers.** Sync every header to this repository's slug and path;
      the help generator's slug and path to match.
- [ ] **Docs.** `README.md`, `AGENTS.md`, the skills, the nvim
      `AGENTS.md` and `README.md`, the moved records, the decision and the
      to-do list.
- [ ] **Spell words.** Bring chewytop's uncommitted words into the source.
- [ ] **Verify.** `mise run check --all`; commitlint over the branch's
      range; a sandbox apply over a fixture checkout.

## After the Merge

- Retire the commitlint exemption.
- On each host, `chezmoi apply` twice: the first retires the checkout,
  the second prunes what it left.
- Archive `chewygumxx/nvim-config`.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown: -->
