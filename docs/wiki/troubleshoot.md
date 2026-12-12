---
ctime: 2026-11-03
mtime: 2026-12-10
spdx: GPL-3.0-only
title: Troubleshoot
description: >-
  Issues symptomatic of this repository during development and/or production.
  Each entry provides for cause, assessment, metric, prevention, remedy,
  resolution status, external reference and further additional context.
tags:
  - docs
  - troubleshoot
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/docs/wiki/troubleshoot.md
   -
   -->

# Troubleshoot

[Docs Home](./../README.md)

<!-- TODO(@chewygumxx): Finish whatever this was intended to be -->

Each heading is a symptom a person would be expected to search for. Beneath
each include

- **Cause**: Reproducible environment and events necessary to trigger issue.
- **Diagnosis**: Assessment criteria for unique identification.
- **Prevention**: Mitigation practice
- **Solution**: Active response procedure
- **State** and the **Evidence**. The state
  is one of three, and the entry never blurs them:

- **Resolved Defect**: it was a fault and a fix is recorded, with its report or
  commit.
- **Known Limitation**: the behaviour is understood and left as it is, by design
  or for later; a record says so.
- **Workflow Pitfall**: nothing in the code is wrong; working in or on the
  repository goes astray in a known way.

## Neovim Configuration

### `chezmoi apply` stops at `retire-nvim-checkout`

- **Cause**: `~/.config/nvim` is still the clone of nvim-config the old
  external left, and it holds an uncommitted change, an untracked file,
  a stash or a commit on no remote, which deleting it would lose.
- **Diagnosis**: The apply ends with `retire-nvim-checkout: [ERROR]` and
  names what the clone holds.
- **Prevention**: Nothing after a host's first apply since the
  reintegration; the script does nothing once `.git` is gone.
- **Solution**: Bring anything wanted into `home/dot_config/nvim/`,
  discard the rest, then `chezmoi apply` twice: the first retires the
  clone, the second prunes what it left. nvim-config is archived, so a
  commit cannot be pushed there.
- **State**: Workflow Pitfall.
- **Evidence**: [Reintegration design][nvim-spec]; chewytop, 2026-12-10.

### `nvim-types` reports `no-unknown` on code that passed before

- **Cause**: LuaLS infers some reads of a Vim option on one run and not
  the next.
- **Diagnosis**: `Cannot infer type. (no-unknown)` on a local assigned
  from `vim.bo` or `vim.o`, on a tree that has passed.
- **Prevention**: Type such a local outright with `---@type`.
- **Solution**: The same.
- **State**: Resolved Defect, for `vim.bo.formatexpr` in
  `util.markdown_format`: `d9cedb91` (#15).
- **Evidence**: CI run 48531451745 on `f924bb2c`.

### `nvim-docs` reports `docs/` stale with no change to the source

- **Cause**: `emmylua_doc_cli` 0.25.1 renders some type aliases by name on
  one run and expanded on the next.
- **Diagnosis**: The difference is an alias swapped for its expansion,
  as `Range?` for `(Range2|Range4|Range6)?`.
- **Prevention**: None until the generator is fixed upstream.
- **Solution**: Add the expansion to `unstable_aliases` in
  `home/dot_config/nvim/scripts/gendoc.lua`, which writes it by name.
- **State**: Known Limitation, worked around; reporting it upstream is on
  the [to-do list](./../todo.md).
- **Evidence**: [Reintegration design][nvim-spec], implementation notes.

### The pre-commit hook runs a step `extraPreCommitSkip` names

- **Cause**: hk's own Pkl evaluator resolves none of hk-config's hidden
  properties, so `extraPreCommitSkip` adds nothing to the hook's list.
- **Diagnosis**: A whole-project step, such as `nvim-types`, runs on
  `git commit`.
- **Prevention**: Add the step to `preCommitSkip` in `.config/hk.pkl`,
  which restates the hook with hk-config's list written out.
- **Solution**: The same.
- **State**: Known Limitation; reporting it to shared-config is on the
  [to-do list](./../todo.md).
- **Evidence**: [Reintegration design][nvim-spec], implementation notes.

[nvim-spec]: ./../spec/2026-12-10_nvim-config-reintegration-design.md
