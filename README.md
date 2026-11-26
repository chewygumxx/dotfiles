---
ctime: 2026-11-08
mtime: 2026-11-08
spdx: GPL-3.0-only
title: Dotfiles of chewygumxx
description:
tags:
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/README.md
   -
   -->

# Dotfiles of chewygumxx

A [chezmoi](https://www.chezmoi.io)-managed dotfiles repository
(`chewygumxx/dotfiles`). Provides for Zsh, Neovim, Hyprland, WezTerm, Yazi, and
other tool configuration for Linux and Android/Termux hosts, plus a small set
of standalone shell scripts and chezmoi externals.

## Development

Use a Linux checkout with the full Git history, zsh, luacheck and
systemd's user environment generator. Install the pinned tooling, Bun
dependencies and Git hooks with mise.

```sh
mise trust
mise install
bun run check
```

If an existing clone has a repository-local Husky hook path, remove it
before installing. The command only matches this repository's old path.

```sh
git config --local --unset-all core.hooksPath '^\.husky/_$'
```

`mise run lint` checks changed files. Add `--staged` for the index,
`--all` for the whole checkout or `-S lua` for a single hk step.
`mise run format` uses the same selectors and leaves edits unstaged.
`mise run test` verifies the environment registry. `mise run commit`
opens the commit prompt. `mise run act` runs CI locally with Docker.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
