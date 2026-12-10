---
ctime: 2026-11-06
mtime: 2026-12-10
spdx: GPL-3.0-only
title: Todo
description: >-
  Repository scratchpad task list
tags:
  - docs
  - todo
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/docs/todo.md
   -
   -->

# Todo

Living task list file. Items are deleted upon completion.

## Items

- Finish defining the structure of this `docs/` directory, starting with
  what [troubleshoot](./wiki/troubleshoot.md) was meant to be
- Upstream to shared-config the findings of the
  [alignment report](./report/2026-12-10_shared-config-alignment.md):
  - vendir-config to read only the project's mise configurations, then
    drop `min_version` from `.config/mise/config.toml`
  - vendir-config to take `excludePaths`, then vendor shuck's source
  - `readlink` to the house word list, then out of `.config/cspell.json`
  - hk's own Pkl evaluator resolves none of hk-config's hidden
    properties, so `extraPreCommitSkip` adds nothing; then drop the
    restated pre-commit hook from `.config/hk.pkl`
  - `mise run setup` fails in a new worktree: vendir reports "Lazy
    content missing" for `vendor/`
- Finish the
  [nvim-config reintegration](./plan/2026-12-10_nvim-config-reintegration.md)
  after its pull request merges:
  - retire the `Imported-from` exemption in `.commitlintrc.mts`
  - on each host, `chezmoi apply` twice; chewytop's checkout first needs
    its spell words dropped, now in the source, and its branch
    `cgxx/adoring-knuth-ca0uug`, two commits on no remote, settled
  - archive `chewygumxx/nvim-config`, first pushing the 30 commits its
    local `main` has beyond GitHub's, if they should be there too
- Settle the Neovim configuration's documentation layout, starting with
  `home/dot_config/nvim/repository-refactor/establishment/`
- Report upstream that `emmylua_doc_cli` 0.25.1 renders an alias by name
  or expanded at random, then drop `scripts/gendoc.lua`'s workaround
- Resolve whether chezmoi handles `yazi` plugin installation from lock file.
- Refactor `yazi` plugin specification according to
  [note](./note/2026-11-06_chatgpt-conversation-yazi-plugin-spec-refactor.md)

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
