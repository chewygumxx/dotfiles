---
ctime: 2026-11-05
mtime: 2026-12-26
spdx: GPL-3.0-only
title: Record Index
description: >-
  Every record under `docs/`, by subject, oldest first.
tags:
  - docs
  - records
  - index
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/docs/wiki/records.md
   -
   -->

# Record Index

[Docs Home](./../README.md)

Every record under `docs/`, by subject, oldest first. `mise run test`
fails when a record is missing here.

## Web Extensions

How chezmoi installs Firefox add-ons and ungoogled-chromium extensions
from one data list.

- [Design](./../spec/2026-10-08_web-extensions-design.md)
- [Implementation plan](./../plan/2026-10-08_web-extensions.md)
- [How it works, and how to use it](./../note/2026-10-08_web-extensions.md)
- [Verification](./../note/2026-10-08_web-extensions-verification.md)
- [Conversation with Claude](./../note/2026-10-08_claude-conversation-web-extensions.md)

## Home Directory Structure

The purpose-specific home directory, XDG placement, and the
`~/.local/var` convention for inseparable application data.

- [Research and rationale](./../note/2026-11-03_home-directory-research.md)
- [Specification](./../spec/2026-11-03_home-directory-structure-design.md)
- [Implementation plan](./../plan/2026-11-03_home-directory-structure.md)
- [Inventory of entries outside it](./../report/2026-11-03_home-directory-inventory.md)
- [Bun global package relocation](./../report/2026-11-03_bun-global-relocation.md)
- [Codex home relocation](./../report/2026-11-03_codex-home-relocation.md)

## Environment Variable Registry

One chezmoi data file defining every environment variable that more
than one consumer needs.

- [Design](./../spec/2026-11-18_environment-variable-registry-design.md)
- [Implementation plan](./../plan/2026-11-18_environment-variable-registry.md)

## Neovim Configuration

`chewygumxx/nvim-config`, brought back as chezmoi source state under
`home/dot_config/nvim`.

- [Spec fragments design](./../spec/2026-11-21_nvim-spec-fragments-design.md)
- [Spec fragments plan](./../plan/2026-11-21_nvim-spec-fragments.md)
- [Reintegration design](./../spec/2026-12-10_nvim-config-reintegration-design.md)
- [Reintegration plan](./../plan/2026-12-10_nvim-config-reintegration.md)

## Repository Tooling

How the repository is checked, built and worked on.

- [Shared config alignment](./../report/2026-12-10_shared-config-alignment.md)
- [CI provider pin](./../report/2027-01-02_ci-provider-pin.md)
- [Vendor archives](./../report/2027-01-02_vendor-archives.md)

## Git Mirror Cache

A cache of bare repositories that supplies objects to clones and vendored
sources, and that nothing depends on.

- [Design](./../spec/2026-12-26_git-mirror-cache-design.md)
- [Implementation plan](./../plan/2026-12-26_git-mirror-cache.md)
- [CLI and commit retention design](./../spec/2026-12-31_git-mirror-cli-design.md)

## Yazi Plugins

- [Conversation with ChatGPT on the plugin spec](./../note/2026-11-06_chatgpt-conversation-yazi-plugin-spec-refactor.md)

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
