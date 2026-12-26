---
ctime: 2026-11-06
mtime: 2026-12-26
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
- Finish the
  [nvim-config reintegration](./plan/2026-12-10_nvim-config-reintegration.md)
  on chewytele: leave its `~/.config/nvim` checkout with nothing its
  remotes lack, `chezmoi apply` twice, then `mise install` in `~`
- Settle the Neovim configuration's documentation layout, starting with
  `home/dot_config/nvim/repository-refactor/establishment/`
- Report upstream that `emmylua_doc_cli` 0.25.1 renders an alias by name
  or expanded at random, then drop `scripts/gendoc.lua`'s workaround
- Resolve whether chezmoi handles `yazi` plugin installation from lock file.
- Refactor `yazi` plugin specification according to
  [note](./note/2026-11-06_chatgpt-conversation-yazi-plugin-spec-refactor.md)
- Should `ssh-agent-status`, Waybar's warning of a Proton Pass SSH agent
  that the boot left logged out, not cure its friction, revisit reverting
  to OpenSSH's agent and `ssh-add ~/.ssh/identity`. It spans
  `ssh-agent-protonpass{,-failed}.service`, its socket, their
  `*.target.wants/` links, and `SSH_AUTH_SOCK` in
  `home/.chezmoidata/environment.toml`; `ssh-agent-openssh.socket` exists

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
