---
spdx: GPL-3.0-only
title: "`doc/` is generated"
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/home/dot_config/nvim/repository-refactor/establishment/doc.md
   -
   -->

# `doc/` is generated

`doc/` is this repository's own `:help`, rendered by `scripts/genhelp.lua` and
never edited by hand.

The generator deletes the whole tree and recreates it, so an edit here would
vanish on the next run with nothing reported. Change the source it is rendered
from, then regenerate:

```sh
nvim --headless -u scripts/minimal_init.lua -l scripts/genhelp.lua
```

Verify with `git status --porcelain -- doc/` rather than a diff.

A hand edit here survives the write only to die silently at the next run.
The dotfiles repository's `nvim-docs` hk step, which CI runs, fails on a
tree that differs from what the generator makes of the source, and
`scripts/check-nvim-docs --fix` regenerates it.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
