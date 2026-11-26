---
ctime: 2026-09-29
mtime: 2026-11-07
spdx: GPL-3.0-only
title: Repository Agentic Instructions
description: >-
  Agentic instructions regatrding the prose rules, layout and
  conventions of this dotfiles configuration repository.
tags:
  - agents
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/AGENTS.md
   -
   -->

# Repository Agentic Instructions

<!-- TODO: This AGENTS.md desperately needs refactoring -->

<!-- TODO: The below is README.md documentation -->

## What this repository is

A [chezmoi](https://www.chezmoi.io)-managed dotfiles repository
(`chewygumxx/dotfiles`). It holds Zsh, Neovim, Hyprland, WezTerm, Yazi, and
other tool configuration for Linux and Android/Termux hosts, plus a small set
of standalone shell scripts and chezmoi externals.

## Repository layout

There are two chezmoi source-root-shaped directories in this repo, but only one
is actually wired up:

- `home/`: the active source root. `.chezmoiroot` points here, and
  `home/.chezmoi.toml.tmpl` sets `sourceDir` for it. Applied to `$HOME` via
  `chezmoi apply`/`chezmoi init` as the normal user. Files follow chezmoi's
  source-attribute naming: `dot_config` maps to `~/.config`, `dot_local` maps to
  `~/.local`, `private_dot_ssh` maps to `~/.ssh` (restricted perms),
  `executable_*` maps to `+x` files, `symlink_*` maps to symlinks, `run_*` (in
  `.chezmoiscripts/`) maps to one-shot/change scripts, and
  `.chezmoiignore`/`.chezmoiremove`/`.chezmoiexternals/*.toml` control ignored
  files, removals, and externally-fetched binaries respectively.
- `root/`: root-owned, system-level files (`/etc/...`), laid out as if it were
  a second source root (paths map directly, e.g. `root/etc/fstab` corresponds to
  `/etc/fstab`, since there's no `dot_` prefixing needed outside `$HOME`).
  The repo keeps it as reference material in chezmoi's naming convention.
  It has no `.chezmoiroot` or `.chezmoi.toml.tmpl`, and no script applies it.

### Paired `.*` and `dot_*` dev-tool configs

Some config dirs under `home/` hold what looks like a duplicate pair, e.g.
`home/dot_config/hypr/dot_luacheckrc` and `home/dot_config/hypr/.luacheckrc`.
They are one file: the `.*` name is a tracked git symlink to its `dot_*`
sibling (`.luacheckrc -> dot_luacheckrc`). Each name has its own job:

- `dot_*` is the real file, and the copy chezmoi deploys (`dot_luacheckrc`
  becomes `~/.config/hypr/.luacheckrc`), so the tools also work when editing
  the deployed config.
- `.*` exists only for working in the repo. chezmoi ignores source entries
  that start with `.` (other than `.chezmoi*`), so it is never deployed. The
  tools look for their config by its real dot name in the source tree: the
  pre-commit hook walks up for the nearest `.luacheckrc`, luafmt reads
  `.luafmt.toml`, and LuaLS reads `.luarc.json`.

Pairs exist in `home/dot_config/{hypr,luarocks,wezterm,yay,yazi}/`
(`git ls-files -s | grep ^120000` lists every tracked symlink). Never delete
either name as a duplicate, never turn the symlink into a copy, and edit the
`dot_*` file. A new Lua config dir gets the same pair: copy a sibling's
`dot_*` files and add the symlinks with `ln -s dot_<name> .<name>`.

<!-- TODO: The above is README.md documentation -->

<!-- TODO: The below content should be specified either closer to the path they
     are significant or elsewhere -->

Externals take their `refreshPeriod` from `home/.chezmoidata/externals.toml`
(`{{ .externals.refreshPeriod }}`, or `$.externals` inside `range`/`with`),
which `gitHub.refreshPeriod` in `home/.chezmoi.toml.tmpl` also includes;
never hardcode one.

Neovim config is **not in this repo**: `nvim-config.toml.tmpl` in
`home/.chezmoiexternals/` clones `chewygumxx/nvim-config` as a git-repo
external straight into `~/.config/nvim`. Change it in that repo.

Zsh config **is in this repo**, in `home/dot_config/zsh/`, deployed to
`~/.config/zsh`, the `ZDOTDIR`. It used to be the external
`chewygumxx/zsh-config`; that repo is now only the record of the history
before the move (2026-11-03), so never edit it. In the source:

- `/etc/zsh/zshenv` sets `ZDOTDIR` (copied by hand from the inert
  `root/etc/zsh/zshenv`); `home/symlink_dot_zshenv` links `~/.zshenv` to
  `.config/zsh/.zshenv` for hosts where it doesn't.
- `.zshenv`/`.zshrc` are `dot_zshenv`/`dot_zshrc`. The files in `func/`,
  `wrap/` and `comp/` are autoloaded, so they take no `executable_`.
- The subdirectories use plain names so `~zsh/env`, `~zsh/rc` and similar
  paths work in the source tree. When renaming or removing a managed file,
  add its old target path to `home/.chezmoiremove` so Zsh stops loading it.
  Keep host-generated files and per-host `*.local.*` overrides listed in
  `home/dot_config/zsh/.chezmoiignore`.
- Commit zsh changes with the single scope `zsh`. The imported commits'
  scopes `env`, `rc` and `wrap` are not in `scope-enum`; don't add them.

Every environment variable that more than one consumer needs (XDG
directories, `PATH`, `EDITOR`/`PAGER`/..., tool homes such as `CARGO_HOME`,
`SSH_AUTH_SOCK`) is defined once in `home/.chezmoidata/environment.toml`,
whose header documents the schema. `home/.chezmoitemplates/environment/`
renders it into `~/.config/environment.d/zz-user-environment.conf`,
`~/.config/zsh/env/00-environment.env.zsh` and the `IdentityAgent` line of
`~/.ssh/config`. Never set one of them by hand in a consumer: change the data
file. A variable only one program reads stays with that program. A file
removed from `environment.d` (not `exact_`) must be added to
`home/.chezmoiremove`. `.github/scripts/check-environment` (see Checks)
verifies the outputs. The `managing-session-environment` skill covers the
how; the design is
`docs/spec/2026-11-18_environment-variable-registry-design.md`.

The Bun `prepare` script restores the generated agent skills through the
`skills` package script. Codex reads `.agents/skills/`. The skills CLI
also restores its Claude Code copies in `.claude/skills/`.

- This repo's own skills have their source in `skills/<name>/`, and
  `bun run skills:link` links `.agents/skills/<name>` to each. Edit the
  source; the link needs no refresh. They are not in `skills-lock.json`:
  never `skills add` or `skills remove` one, as `remove` deletes the source
  of a skill added from a local path.
- Skills from elsewhere are recorded in `skills-lock.json` and restored by
  `skills experimental_install --frozen-lockfile`, which fails rather than
  rewrite the lock when an upstream skill has moved: run `npx skills
  update` and commit the lock then.

`.agents/skills/` is therefore entirely generated, and git-ignored from the
root `.gitignore`. Write a new skill for this repo in `skills/<name>/`,
never directly under `.agents/skills/`, then run `bun run skills:link`.

Browser extensions for Firefox and ungoogled-chromium are declared once in
`home/.chezmoidata/web-extensions.toml` and installed by the
`.chezmoiexternals` templates inside the Firefox profile and
`dot_local/share/chromium/`; read `docs/note/2026-10-08_web-extensions.md`
before changing any of it. Never `chezmoi apply` those targets against the
real home to test them: use
`skills/chezmoi-sandbox/scripts/sandbox-apply.sh`, which adds
`--destination`, `--persistent-state`, `--cache` and `--exclude=scripts`
under a temp dir (scripts would otherwise write to the real home even from a
sandbox).

<!-- TODO: The above content should be specified either closer to the path they
     are significant or elsewhere -->

<!-- The following content until EOF is appropriate to be recorded here
   -->

## Conventions

### Commit Granularity and Message Linting

Continuously granularly commit as you work. Compose single-line commit messages
whenever appropriate. If the granular commit considerably warrants further
context than what a single-line commit message can provide, then include such
within the commit message body.

- The commit-msg hook and shared CI run commitlint with
  `.commitlintrc.mts`. The types come from `@chewygumxx/commitlint-config`.
  The header limit is 50 characters, the body line limit is 72, and the
  subject must have text. Start or sentence case is a warning.
- This repo defines its scopes in `.commitlintrc.mts`, such as `zsh`,
  `yazi`, `hypr`, and `systemd`. Scope is optional and multiple scopes
  use a slash, as in `feat(zsh/hypr): ...`. Add a new scope before its
  first scoped commit. See the `new-dotfile` skill.
- `mise run commit` or `bun run commit` opens the interactive cz-git
  prompt with the same types, scopes and message limits.

### Standard File Header

Nearly every tracked file starts with an editor modeline, an
`SPDX-License-Identifier` line, and a boxed comment giving the repo slug and
the file's repo-relative path
(e.g. `::: :/home/dot_config/wezterm/wezterm.lua`), using the line-comment
syntax for that file's language. Markdown differs: YAML frontmatter (`ctime`,
`mtime`, `spdx`, `title`, `description`, `tags`), then an HTML-comment path
box, with the modeline on the last line. The standard CI workflow syncs
headers on pushes to `main` and pull requests from this repository. It
commits corrections as `chore: Sync header metadata`. When adding a new
file, follow the existing
header style from a sibling file of the same type rather than inventing one; CI
will fix minor drift. The `header-metadata` plugin writes this header into each
new file on Write.

### Indentation

Per `.editorconfig`, 4 spaces by default, 2 spaces for `*.md`. LF line endings,
trailing whitespace trimmed, final newline inserted.

### Repo Metadata

`.repo-metadata.jsonc` is synced to the GitHub repo's own settings
(description, topics, license) by the standard CI workflow on pushes to
`main` and manual dispatches when the metadata App is configured.

## Checks

mise pins development tools and installs the locked Bun dependencies and hk
Git hooks. See the README for setup and migration from Husky.
`bun run check` runs `mise run check --all`, which runs lint and tests.
CI runs it against a full checkout. The shared standard workflow runs
commitlint and syncs header and repository metadata.

- `mise run lint` and `mise run format` use the shared hk steps in
  `.config/hk.pkl`. The default selection is changed files. Use
  `--staged` for the index, `--all` for the checkout, or `-S <step>` for
  a single step. Formatting leaves edits unstaged.
- hk checks staged whitespace and runs `mise run check --staged` before
  committing. It temporarily stashes unstaged edits so checks see the index.
- The dotfiles checks use the nearest `.luacheckrc`, run `zsh -n` and
  shuck on Zsh source, and check TOML, JSON and YAML formatting.
  Chezmoi's `symlink_*` files contain paths and are excluded.
- Biome, ShellCheck and shfmt apply to repository tooling. The Markdown
  standards apply to the root docs and skills. Deployed assets and archived
  documents retain their own formats.
- `mise run test` runs `.github/scripts/check-environment`. It validates
  the registry resolver and compares the rendered environment.d, Zsh and
  SSH outputs for Linux and Android. For a single section, run
  `mise exec -- .github/scripts/check-environment zsh`.
- The same task runs `.github/scripts/check-chezmoi` to check host-specific
  managed paths and verify that a Zsh upgrade prunes stale files while
  preserving local overrides. The test uses a temporary source and
  destination and omits external declarations.
- `bun run typecheck` checks `.commitlintrc.mts` using the shared
  TypeScript configuration.

Use `tombi format --check` to check formatting by hand.
`tombi format --diff` also rewrites the file in place.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown: -->
