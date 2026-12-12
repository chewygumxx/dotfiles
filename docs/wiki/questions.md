---
ctime: 2026-11-03
mtime: 2026-12-10
spdx: GPL-3.0-only
title: Questions
description: >-
  Short answers to the questions a reader of this repository asks, each
  linking the page that explains the subject in full.
tags:
  - docs
  - questions
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/docs/wiki/questions.md
   -
   -->

# Questions

[Docs Home](./../README.md)

These are questions a reader of this repository asks, answered in a few
sentences each. An answer here is short on purpose: the page it links
explains the subject, and this page does not explain it a second time.
What goes wrong, and how to tell, is on
[troubleshoot](./troubleshoot.md); why a choice was made is on
[decisions](./decisions.md).

## Neovim Configuration

### Where is the Neovim configuration?

In `home/dot_config/nvim/`, which chezmoi deploys to `~/.config/nvim`. It
was `chewygumxx/nvim-config`, now archived, until it came back with its
history on 2026-12-10. Its [README](./../../home/dot_config/nvim/README.md)
describes it.

### Why do `:Lazy update` and `zg` change files in the checkout?

Neovim writes lazy.nvim's lockfile and the spell word list to the
checkout it was deployed from, not to chezmoi's copy, which the next
apply would overwrite. Commit what they change. The README's Deployment
section says how.

### How are Neovim's checks and tests run?

From the repository root, `mise run test:nvim` runs the tests, and the
hk steps `nvim`, `nvim-queries`, `nvim-types` and `nvim-docs` the
checks, as the README's Checks section lists.

### Why do some commits use scopes such as `spec` or `util`?

They are nvim-config's own history, each with an `Imported-from` trailer
naming its id there. New commits use `nvim`. The
[decision](./decisions.md#nvim-configs-history-merged-exempt-from-commitlint-once)
records why.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
