---
ctime: 2026-09-27
mtime: 2026-12-10
spdx: GPL-3.0-only
title: Snippet manifest
paths:
  - "snippets/**/*"
tags:
  - llm
  - claude
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/home/dot_config/nvim/repository-refactor/establishment/snippets.md
   -
   -->

# `snippets/` is not currently reached at runtime

A friendly-snippets-style manifest plus per-language JSON, in the shape LuaSnip
loads.

LuaSnip is **elided** in `lua/plugin.lua`, so its spec loads and the plugin does
not. Nothing here takes effect in a running Neovim until that changes, which
means an edit cannot be confirmed by trying the snippet: check the JSON against
the manifest instead.

`lua/plugin.lua` holds what elision is: a spec whose plugin is listed there
gets `cond = false`.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
