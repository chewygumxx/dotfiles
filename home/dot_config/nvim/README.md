---
ctime: 2026-09-26
mtime: 2026-12-10
spdx: GPL-3.0-only
title: Neovim configuration
description: >-
  The Neovim configuration chezmoi deploys to ~/.config/nvim, plugin-managed
  by lazy.nvim, checked by a mini.test suite and a LuaLS typecheck.
tags:
  - nvim
  - lua
  - config
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/home/dot_config/nvim/README.md
   -
   -->

# Neovim configuration

The Neovim configuration chezmoi deploys to `~/.config/nvim`. It was the
repository `chewygumxx/nvim-config` until 2026-12-10, when it came back into the
dotfiles with its history; its commits carry an `Imported-from` trailer naming
their id there.

Plugins are managed by [lazy.nvim](https://lazy.folke.io), language servers by
Neovim's native `vim.lsp.config`, and every tool version by
[mise](https://mise.jdx.dev). The test suite is
[mini.test](https://github.com/nvim-mini/mini.test), currently 843 cases.

## Requirements

- **Neovim 0.12.5 or later.** The dotfiles repository's `.config/mise/` pins
  the exact release the tests run on, and the configuration uses 0.11+ APIs
  throughout (`vim.lsp.config`, `vim.lsp.enable`). On a host, Neovim comes from
  the package manager.
- **git**, for the plugin manager, the statusline's repository notation, and the
  WIP snapshot feature.
- **`mise`**, for the editor toolchain mason would otherwise fetch: language
  servers, linters, formatters, debug adapters and `universal-ctags`, pinned in
  the global configuration's `conf.d/nvim.toml`. Termux is why: `lua/plugin.lua`
  switches the whole mason trio off there, because Termux has no toolchain for
  it, so `mise` is that platform's only supported route to the same binaries.

## Deployment

chezmoi copies what Neovim reads into `~/.config/nvim`: `init.lua`, `lua/`,
`lsp/`, `queries/`, `snippets/`, `spell/`, `doc/` and `lazy-lock.json`.
`.chezmoiignore` keeps the rest here, and `.chezmoiremove` prunes from the host
whatever the source no longer has, since a stale server in `lsp/` or spec in
`lua/spec/` would still load. Every name here is its deployed name, never a
chezmoi prefix, so this directory is itself a working configuration that the
tests and tools run in.

What the configuration writes at run time and tracks, lazy.nvim's lockfile and
the word list `zg` adds to, goes to this checkout rather than to chezmoi's copy:
`lua/util/checkout_dir.lua.tmpl` renders the source directory on deployment,
and `util.checkout` reads it. Commit what `:Lazy update` or `zg` changes.

A host whose `~/.config/nvim` is still a clone of nvim-config, as the old
external left it, has it retired by the dotfiles repository's
`home/.chezmoiscripts/run_before_retire-nvim-checkout` before an apply. It fails
the apply while the clone holds an uncommitted change, an untracked file, a
stash or a commit on no remote, and otherwise deletes its tracked files and
`.git`; the next apply prunes the rest.

## Layout

```
init.lua                 Entry point; calls setup() per top-level module
lua/option/              Vim options, including the statusline install
lua/keymap/              Global mappings
lua/filetype/            Custom detection, plus one module per filetype
lua/autocmd.lua          Augroups and autocommands
lua/usercmd/             User commands, each delegating to a feature module
lua/plugin.lua           Which plugins are enabled, disabled, or installed-but-unloaded
lua/spec/                One lazy.nvim spec per plugin, named for the plugin
lua/spec/<spec>/         A spec's fragments: its elaborate values, one per file
lua/util/                Shared helpers: git, headers, WIP snapshots, statusline, ...
lsp/                     One config per language server (runtimepath convention)
queries/                 Tree-sitter query overrides and extensions
snippets/                friendly-snippets-style manifest and per-language JSON
types/                   ---@meta stubs for what LuaLS cannot see on its own
tests/                   The mini.test suite, one file per module under test
scripts/                 Headless entry points: test runner, typecheck sweeps
docs/                    Generated LuaCATS reference; never edited by hand
doc/                     Generated :help and its tags; never edited by hand
spell/                   Compiled spell file, and the word list zg adds to
repository-refactor/     Notes by subject, until the documentation layout settles
```

`init.lua` loads those modules in a deliberate order, documented inline there:
`option`, `keymap`, `filetype` (after both, so its `FileType` overrides win),
`autocmd`, `usercmd`, then `plugin` (after the mappings, filetypes and augroups
its specs key off), and `highlight` last, so it outranks whatever the
colourscheme and Tree-sitter set.

## Checks

The dotfiles repository runs them, from its root, through mise and hk. The
pre-commit hook lints the staged files; the whole-configuration checks and the
tests are left to CI, which runs `mise run check --all`. The scripts named
below are the repository's, in its root `scripts/`, not this directory's.
Before the type check, the docs check and the tests, its `scripts/nvim-deps`
clones the mini.test and lazy.nvim this configuration pins into Neovim's data
directory, when either is absent, so the first run needs the network.

| What                       | Command                                   |
| -------------------------- | ----------------------------------------- |
| luafmt and selene          | `mise run lint --step nvim`               |
| Query format and lint      | `mise run lint --step nvim-queries`       |
| Typecheck and annotations  | `mise run lint --all --step nvim-types`   |
| Generated docs and help    | `mise run lint --all --step nvim-docs`    |
| Regenerate docs and help   | `mise run format --all --step nvim-docs`  |
| Tests                      | `mise run test:nvim`                      |

The typecheck, `scripts/check-nvim-types`, exports `VIMRUNTIME`, so that
`$VIMRUNTIME/lua` in `.luarc.json`'s `workspace.library` resolves, and reads
LuaLS's `no problems found` summary line rather than its exit code, which some
releases leave at zero with problems found.

Query formatting is owned by the tool, not by you: the step's fix rewrites
`queries/`, and runs twice, since one write pass does not converge. Note it
indents at two spaces and offers no way to change that, which is why
`.editorconfig` has a `[*.scm]` block.

Nothing under `docs/` or `doc/` is written by hand. `scripts/check-nvim-docs`
regenerates both in a copy of this directory and fails if either differs, so a
stale page cannot survive a pull request. Regenerate after changing any
annotation under `lua/`, `lsp/` or `init.lua`, a mapping, a user command, an
option, an autocommand or a plugin spec's `keys`.

To run part of the suite, set `MINITEST_PATTERN` to a Lua pattern matching the
case descriptions you want:

```sh
MINITEST_PATTERN='util%.header' mise run test:nvim
```

One sweep exists that no gate runs, because it is for reading rather than
satisfying: `scripts/typecheck_sensitive.lua` repeats the typecheck at `Hint`,
ie. everything the gate ignores.

## Features worth knowing about

**Mise script highlighting.** Tree-sitter highlights string-valued `run`
commands in mise TOML files as Bash, or as the language named by a multiline
script's shebang. `util.treesitter.shebang_lang` reads it through a direct path
or `env` (flags such as `-S` included), drops version suffixes and maps runners
to their language, so `uv` is Python and `deno` TypeScript. Bash file tasks also
highlight `#MISE` metadata as TOML and `#USAGE` blocks as KDL, including spaced
and bracketed prefixes. The queries extend the existing language queries and
follow the [mise Neovim cookbook](https://mise.jdx.dev/mise-cookbook/neovim.html).

**WIP snapshots.** `lua/util/wip.lua` commits the in-memory text of a tracked
buffer onto `refs/wip/<branch>` every couple of seconds, using git plumbing
only, so unsaved work survives a crash without any of it becoming visible
repository state. HEAD, the index and the working tree are never written, and
`refs/wip/*` stays out of `git branch`, `git log` and `git push`. Recovery is
plain git:

```sh
git log refs/wip/main
git show refs/wip/main:lua/util/wip.lua
git restore --source=refs/wip/main -- lua/util/wip.lua
```

`XXWip` takes `toggle`, `enable`, `disable` and `snapshot`, plus a bang-only
`drop`. Nothing prunes the ref, so it grows until dropped.

**Repository-aware statusline.** The leading `%f` of Neovim's default statusline
is replaced with the same notation this repository writes into its file headers,
ie. `~chewygumxx/dotfiles.git:main:/home/dot_config/nvim/lua/util/statusline.lua`,
coloured a part at a time. A path's tail alone is ambiguous across checkouts and worktrees of
one project; the slug and branch disambiguate them. Nothing in the render path
calls git.

**Markdown list continuation.** Neovim will not continue a Markdown list, and
not by omission: its own ftplugin removes the `formatoptions` flags that would.
`lua/util/markdown_list.lua` computes the next `- `, `- [ ] `, `2. ` or `> `
prefix instead, on `o`, `O` and `<M-CR>`, and never on `<CR>`, which belongs to
completion.

**Its own `:help`.** `doc/nvim-config.txt` is generated from the configuration
rather than written beside it, so `:help nvim-config` answers with the mappings,
commands, options and autocommands actually registered. `stdpath("config")` is
always first on `runtimepath`, which is what makes a config repository able to
host help at all; `doc/tags` is tracked because lazy.nvim runs `helptags` for
plugins and never for the configuration directory. Nothing is parsed out of the
source: each module's `setup()` is called under a stub of the API it writes
through.

**File headers.** Nearly every tracked file opens with a modeline, an SPDX
identifier and a boxed comment naming the repository and the file's path within
it. `XXInsertHeader` writes one, a GitHub Action corrects drift on every push,
and Markdown files split the three: the SPDX identifier is a `spdx:` key in the
YAML frontmatter, the box an HTML comment beneath it, and the modeline an HTML
comment on the last line. Saving one keeps `title:`, `mtime:` and the box in
step with the document.

## Contributing

Commits follow the dotfiles repository's rules, in its `AGENTS.md`: Conventional
Commits with the `nvim` scope, headers within 50 characters, and
`mise run commit` to compose one. The scopes of nvim-config's own history,
`hl`, `opt`, `ft`, `key`, `ucmd`, `acmd`, `lsp`, `spec`, `util` and `asset`,
are not accepted for new commits.

[`AGENTS.md`](./AGENTS.md) holds this configuration's conventions, and a table
saying where the reasoning for each subsystem lives. Start there before changing
anything structural.

## Licence

`(0BSD OR CC0-1.0)`, as the rest of the repository: see its `REUSE.toml`
and `LICENSES/`.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
