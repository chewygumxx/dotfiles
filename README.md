---
title: Dotfiles of chewygumxx
description: >-
  Repository documentation root.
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
systemd's user environment generator. The linters and tasks use the packages
from [shared-config](https://github.com/chewygumxx/shared-config).

If an existing clone still has the old Husky hook path, clear it before
installing.

```sh
git config --local --unset-all core.hooksPath '^\.husky/_$'
```

Install the pinned tooling, Bun dependencies and Git hooks with mise.

```sh
mise trust
mise install
bun run check
```

- `mise run lint` checks changed files. Add:
  - `--staged` for the index,
  - `--all` for the whole checkout, or
  - `-S lua` for a single hk step.
- `mise run format` uses the same selectors and leaves edits unstaged.
- `mise run test` checks the environment registry. Also exercises chezmoi
  host selection and Zsh upgrades in a temporary destination.
- `mise run commit` opens the commit prompt.
- `mise run act` from a regular clone to run CI locally with Docker.
  The shared task copies the clone's Git directory into the runner.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
