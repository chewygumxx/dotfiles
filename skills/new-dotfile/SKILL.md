---
name: new-dotfile
description: >-
  Checklist for bringing a new file or config area under chezmoi in this repo:
  source-attribute naming, per-host ignores, file header, and the commitlint
  scope that its commits will need. Use when adding a config file, a new tool's
  config directory, a script under ~/.local/bin, a systemd unit, or an
  external.
ctime: 2026-10-09
mtime: 2026-12-10
spdx: (0BSD OR CC0-1.0)
title: "New dotfile"
tags:
  - claude
  - skill
  - chezmoi
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/skills/new-dotfile/SKILL.md
   -
   -->

# New dotfile

Work through each step; skip one only when it plainly does not apply.

## 1. Source path

Everything applied goes under `home/` (the `.chezmoiroot`). Never `root/`
(inert reference) or `template/`. Map the target path to source attributes,
prefixes stacking in chezmoi's order (`private_`, `readonly_`, `empty_`,
`executable_`, then `dot_`):

| Target | Source |
| --- | --- |
| `~/.config/foo/bar.toml` | `home/dot_config/foo/bar.toml` |
| `~/.local/bin/tool` (+x) | `home/dot_local/bin/executable_tool` |
| `~/.ssh/config` (0600 dir) | `home/private_dot_ssh/config` |
| symlink | `symlink_<name>` holding the target path only |
| rendered per host | append `.tmpl` |
| `~/.config/zsh/env/foo.env.zsh` | `home/dot_config/zsh/env/foo.env.zsh` |
| `~/.config/zsh/func/foo` (autoloaded) | `home/dot_config/zsh/func/foo`, no `executable_` |

`chezmoi add` on the real file does this naming for you; it only writes the
source dir, so it is safe to run. Check the result with
`chezmoi source-path <target>`.

- Existing `symlink_*` files hold a path, not content: the linters and
  pre-commit skip them, so don't "fix" their extension.
- A Lua config dir also needs the `.luacheckrc`/`.luafmt.toml`/`.luarc.json`
  symlinks to their `dot_*` files; see "Paired dot files" in `README.md`.
  Neovim's is the exception.
- Neovim lives under `home/dot_config/nvim/`, every name its deployed
  name and never a chezmoi prefix. A file that serves only the source goes
  in its `.chezmoiignore`; its `.chezmoiremove` prunes deleted files from
  the host by itself. Commit with scope `nvim`. See its `AGENTS.md`.
- Zsh lives in this repo under `home/dot_config/zsh/`. Add retired Zsh
  target paths to `home/.chezmoiremove` and host-generated files to
  `home/dot_config/zsh/.chezmoiignore`. Commit with scope `zsh`. See
  `AGENTS.md`.
- Templates: `missingkey=error` is on, so every `.foo` must exist in data.
  Shared data lives in `home/.chezmoidata/*.toml`.

## 2. Externals

A downloaded binary or archive is an external, not a committed file:
`home/<dir>/.chezmoiexternals/<name>.toml.tmpl`, copied from a sibling such as
`home/dot_local/bin/.chezmoiexternals/print-quote.toml.tmpl`. Use
`refreshPeriod = {{ .externals.refreshPeriod | quote }}` (`$.externals` inside
`range`/`with`); never hardcode a period. Browser extensions instead go in
`home/.chezmoidata/web-extensions.toml`: read
`docs/note/2026-10-08_web-extensions.md` first.

## 3. Per-host ignores

`home/.chezmoiignore` matches **target** paths (no `dot_`/`executable_`) in
three blocks: ignored everywhere, ignored on chewytop (desktop), ignored on
chewytele (Termux, detected by `.chezmoi.destDir`). A desktop-only tool (any
Wayland/Hyprland, browser or systemd piece) needs an entry in the Termux block;
a Termux-only one in the chewytop block. Scripts are listed as
`.chezmoiscripts/<name>` without the `run_*_` prefix.

## 4. Header

The `header-metadata` plugin writes the house header into each new file on
Write, copied from the nearest headed sibling. Confirm the result: modeline
with the right `filetype=`, `SPDX-License-Identifier` of `(0BSD OR CC0-1.0)`,
and the boxed `~chewygumxx/dotfiles.git` / `::: :/<repo path>` lines in the
file's comment syntax (`#`, `--`, `//`, `/* */`, and in Markdown an HTML
comment on the first lines, with no frontmatter or SPDX line). Formats with no
comments (plain `.json`) get none. A shebang, if any, stays on line 1. CI's
`sync-header-metadata` fixes path drift later. A chezmoi template's SPDX
line is fenced by `{{- /* REUSE-IgnoreStart */ -}}` and
`{{- /* REUSE-IgnoreEnd */ -}}`, as its siblings' are.

A file copied from a tool's defaults or another project, such as a
dumped default configuration, is that project's: give its licence in the
header's SPDX line, add an annotation naming the licence and its holders to
`REUSE.toml`, and its text to `LICENSES/` with `reuse download <id>`.

## 5. Commit scope

A scope is optional, but `scope-enum` blocks any scope not listed, so
`feat(<tool>): ...` fails until `<tool>` is in `scopes.enum` in
`.commitlintrc.mts`. If it is missing, add an entry in alphabetical position,
matching neighbours:

```ts
{
    name: "<tool>",
    fullName: "<Proper Name>",
    description: "<Short Category>",
},
```

worktrunk's commit-message LLM reads the scopes from there through
`mise run commit:rules`, so no other list needs it. Commit that first
(`build: Add <tool> commit scope`), after `mise run lint --step tsc`. For the
config itself, use a message such as
`feat(<tool>): Add <tool> config`: 50-char header limit, no em dashes, no AI
trailer.

## 6. Verify

- The `lint-on-edit` hook already linted the file on save; fix anything it
  reported.
- `chezmoi managed | grep <name>` (shows it is tracked and not ignored).
- Render it without touching the real home with the `chezmoi-sandbox` skill:
  `skills/chezmoi-sandbox/scripts/sandbox-apply.sh ~/<target>`, then
  inspect the file and its mode.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown: -->
