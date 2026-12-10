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
- Resolve whether chezmoi handles `yazi` plugin installation from lock file.
- Refactor `yazi` plugin specification according to
  [note](./note/2026-11-06_chatgpt-conversation-yazi-plugin-spec-refactor.md)

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
