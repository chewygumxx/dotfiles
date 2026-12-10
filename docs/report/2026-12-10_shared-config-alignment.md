---
ctime: 2026-12-10
mtime: 2026-12-10
spdx: GPL-3.0-only
title: Shared Config Alignment
description: >-
  Bringing the repository's tooling onto the shared-config collections and
  standard template, what was kept apart from it and why, and what is left.
tags:
  - dotfiles
  - tooling
  - mise
  - report
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/docs/report/2026-12-10_shared-config-alignment.md
   -
   -->

# Shared Config Alignment

Date: 2026-12-10, from `19937ec1` to `4ffbb878`. The reference was
shared-config at `33be019`: the collections, validate-config 0.2.1,
build-config 0.3.1, common-config 0.3.0, agentic-library 0.2.1 and
doc-config 0.1.0, and create-repo's `standard` template. Two reviews
preceded it; this records what was done and what was decided.

## Changes

| Area           | Before                                         | After                                                        |
| -------------- | ---------------------------------------------- | ------------------------------------------------------------ |
| Dependencies   | 33 packages, mostly caret ranges               | The five collections, pinned exactly                         |
| mise pins      | hk and every linter pinned in `config.toml`    | From hk-config's and worktrunk-config's `conf.d/` links      |
| mise tasks     | Seven tasks restating the shipped ones         | `test` alone, in `tasks/standard.task.toml`                  |
| Test map       | `tests/*/tasks.toml` never loaded              | Loaded, with `test:environment`, `test:chezmoi`, `test:docs` |
| Pre-commit     | `mise run check --staged`, tests included      | hk-config's hook: lint the staged files                      |
| Skills         | `.claude/skills/` lacked the 8 repo skills     | `scripts/link-skills` links them for both agents             |
| vendir         | None                                           | `vendor/` synced on setup, with chezmoi and luafmt's source  |
| commitlint     | A hand-built cz-git prompt                     | commitlint-config's own; scope `agent` replaces `skill`      |
| Configurations | Biome, knip, secretlint and `.gitignore` apart | As the template has them; `.yamllint.yaml` deleted           |
| Docs           | `AGENTS.md` held the README's content          | Rules beside their paths; living docs pages linted           |

The collections' pins held some CLIs back from the versions Dependabot
had reached: Biome 2.6.10 to 2.6.9, cspell 10.7.0 to 10.6.0, knip 6.53.0
to 6.49.0, prettier 3.10.2 to 3.10.1 and commitizen 6.0.0 to 4.3.2.

## Kept Apart From the Template

- **Release Please** is not adopted: the repository publishes nothing.
- **CI's `check` job** passes `fetch-depth: 0` and `apt-packages` to the
  shared `lint.yaml`: the environment test reads the full history, and
  the checks call Zsh and luacheck.
- **`lint-format: false`** in the standard workflow, as its generic
  linters would read `home/`.
- **The skills task** runs `scripts/link-skills` after the shared
  `cgxx-skills`, since the skills CLI cannot link a skill from a path.
- **`min_version`** stays in `.config/mise/config.toml`, at the global
  configuration's version; see the vendir finding below.
- **`.config/wt.toml`** is left to compose-config, unchanged.

## Findings

- **vendir's mise source depends on the host.** cgxx-vendir takes mise's
  version from the highest `min_version` of every configuration
  `mise config ls` names, the user's global one included. On this host
  that gave `v2026.11.11`; a CI-like checkout without the global
  configuration gave `v2026.11.6`, so `cgxx-vendir check` failed there.
  shared-config's own check fails locally for the same reason. Pinning
  `min_version` here works around it; vendir-config should read only the
  project's configurations.
- **shuck's source is not vendored**: its checkout holds a dangling
  symlink, `.agents/.claude`, which vendir refuses, and cgxx-vendir
  offers no `excludePaths`.
- **The skills CLI refuses a stale lock** non-interactively, as under an
  agent. `CGXX_SKILLS_UPDATE=1 mise run skills` rewrites it.
- **`main`'s CI failed on `19937ec1`**: the merge commit's header, with
  `(#12)` appended, ran to 52 characters.
- **`readlink`** was added to `.config/cspell.json`; it belongs in the
  house word list.

## Verification

`mise run check --all` passed after the last change: every hk step, the
two chezmoi checks and 89 Bun tests. `mise run format --all` left the
tree unchanged. A copy of the repository outside the home directory,
with no global mise configuration, passed `cgxx-vendir check`.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
