---
ctime: 2026-09-27
mtime: 2026-12-10
spdx: GPL-3.0-only
title: Headless entry points
paths:
  - "scripts/**/*"
tags:
  - llm
  - claude
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/home/dot_config/nvim/repository-refactor/establishment/scripts.md
   -
   -->

# `scripts/` may not reach the network

Every script here runs headless, in CI as well as locally, and **none of them
may reach the network**. A script that fetches is a script that passes on a warm
machine and fails on a cold one, which makes a red CI run say nothing about the
change that triggered it.

What these scripts need installed, mini.test and lazy.nvim, the dotfiles
repository's own `scripts/nvim-deps` clones before its checks and tests run:
fetching belongs there, outside this directory.

`scripts/lazy_merge.lua` is the worked example rather than the exception. It
asserts lazy.nvim is already installed instead of letting `util.lazy.setup`
clone it, and it forces `install = { missing = false }` with `checker` and
`rocks` both disabled, because all three of those fetch. Anything new here that
touches plugin state owes the same three switches.

Each script's header says what it is for.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
