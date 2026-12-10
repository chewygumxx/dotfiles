---
ctime: 2026-09-27
mtime: 2026-12-10
spdx: GPL-3.0-only
title: Generated LuaCATS reference
paths:
  - "docs/**/*"
tags:
  - llm
  - claude
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/home/dot_config/nvim/repository-refactor/establishment/docs.md
   -
   -->

# `docs/` is generated

`docs/` is the browsable LuaCATS reference, rendered by `scripts/gendoc.lua`
from the annotations under `lua/`, and never edited by hand.

The generator deletes the whole tree and recreates it, so an edit here would
vanish on the next run with nothing reported. Change the annotation it is
rendered from, then regenerate:

```sh
nvim --headless -u scripts/minimal_init.lua -l scripts/gendoc.lua
```

Verify with `git status --porcelain -- docs/` rather than a diff.

The dotfiles repository's `nvim-docs` hk step, which CI runs, fails on a
tree that differs from what the generator makes of the source, and
`scripts/check-nvim-docs --fix` regenerates it.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
