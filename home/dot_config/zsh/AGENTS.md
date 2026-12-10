---
title: Zsh Configuration
description: >-
  Rules for the Zsh configuration that deploys to ~/.config/zsh, the
  ZDOTDIR.
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/home/dot_config/zsh/AGENTS.md
   -
   -->

# Zsh Configuration

This directory deploys to `~/.config/zsh`, the `ZDOTDIR`; this file is
listed in `.chezmoiignore` beside it, so it never deploys. Until
2026-11-03 the configuration was the external `chewygumxx/zsh-config`,
which now only records the history before the move: never edit it.

- `/etc/zsh/zshenv` sets `ZDOTDIR`, copied by hand from the inert
  `root/etc/zsh/zshenv`. `home/symlink_dot_zshenv` links `~/.zshenv` to
  `.config/zsh/.zshenv` for hosts where it does not.
- `.zshenv` and `.zshrc` are `dot_zshenv` and `dot_zshrc`. The files in
  `func/`, `wrap/` and `comp/` are autoloaded, so they take no
  `executable_`.
- The subdirectories keep plain names, so `~zsh/env`, `~zsh/rc` and
  similar paths work in the source tree too.
- When renaming or removing a managed file, add its old target path to
  `home/.chezmoiremove`, or Zsh keeps loading the deployed copy.
- `.chezmoiignore` here lists the files a host generates and the per-host
  `*.local.*` overrides; keep both out of the source.
- `env/00-environment.env.zsh` is rendered from the environment registry:
  the `managing-session-environment` skill covers it.
- The `zsh` lint step runs `zsh -n` and shuck, by `.shuck.toml`, on
  every file here but the templates.
- Commit with the single scope `zsh`. The imported commits' scopes `env`,
  `rc` and `wrap` are not in `scope-enum`; do not add them.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
