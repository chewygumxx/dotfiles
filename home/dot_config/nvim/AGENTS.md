---
spdx: GPL-3.0-only
title: AGENTS.md
description: >-
  The long-form reference for this configuration: why each decision is the way
  it is, and what a given change is likely to break.
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/home/dot_config/nvim/AGENTS.md
   -
   -->

# AGENTS.md

The dotfiles repository's `AGENTS.md` holds the rules that apply everywhere,
commits and file headers among them; this file holds what is particular to the
Neovim configuration.

When appropriate and worthwhile to compact, append the following
newline-delimited items to your response:

- A `/compact <summary>`
- Appraisal rating scaled 1-100
- Risk assessment rating scaled 1-100
- Terse single-sentence justification.

## What this directory is

The Neovim configuration chezmoi deploys to `~/.config/nvim`, plugin-managed by
[lazy.nvim](https://lazy.folke.io). It was the repository
`chewygumxx/nvim-config` until 2026-12-10, and came back into the dotfiles with
its history.

Anything that is a fact about the code belongs in `README.md` or a doc comment.
Anything that is a reason belongs in the narrowest file that can hold it,
because that is the one that loads only when it matters. A new reason almost
never belongs here.

## Where the reasons live

| Subject                                                   | Where                                           |
| --------------------------------------------------------- | ----------------------------------------------- |
| Deployment, the checks and the commands that run them     | `README.md`                                     |
| `doc/` and `docs/`, and the two generators that own them  | `repository-refactor/establishment/doc{,s}.md`  |
| Plugins, specs, `lua/plugin.lua`, `lazy-lock.json`        | `repository-refactor/establishment/spec.md`     |
| Filetype detection and dispatch                           | `repository-refactor/establishment/filetype.md` |
| What belongs in a per-server file                         | `repository-refactor/establishment/lsp.md`      |
| The shared helpers and their annotation habits            | `repository-refactor/establishment/util.md`     |
| Writing a test, and what the registry files police        | `repository-refactor/establishment/tests.md`    |
| Tree-sitter queries and their layout                      | `repository-refactor/establishment/queries.md`  |
| `scripts/`, `types/`, `snippets/`                         | `repository-refactor/establishment/`, by name   |
| The statusline, WIP snapshots, Markdown list continuation | the header of the module under `lua/util/`      |

## Deployment

Every name here is its deployed name. chezmoi copies what Neovim reads to
`~/.config/nvim`; `.chezmoiignore` keeps the rest here, and `.chezmoiremove`
prunes from the host what the source no longer has. Never give a path here a
chezmoi prefix, such as `exact_` or `dot_`: the tests, LuaLS, luafmt, selene and
the generators all run in this directory, and `.chezmoiremove` would list a
renamed file as stale. A file that only serves working here, as a test or a
script does, belongs in `.chezmoiignore`.

What the configuration writes at run time and tracks goes to the checkout, not
to chezmoi's copy, through `util.checkout`: lazy.nvim's lockfile, `'spellfile'`
and the markdownlint fallback. Anything new of that kind goes the same way, or
the next apply overwrites it.

## Architecture

`init.lua` calls `require(modpath).setup()` per top-level module, in an order
documented inline there. Machine- and environment-specific choices, ie.
colourscheme, fuzzy finder and the Herdr and Termux checks, are made at the
point of use rather than through an indirection layer.

Language servers use Neovim's **native** `vim.lsp.config` and `vim.lsp.enable`,
one complete table per server in `lsp/` and everything shared in
`lua/util/lsp.lua`. `nvim-lspconfig` is condemned, so a file supplies its own
`cmd`, `filetypes` and root. This is worth stating here because a new server
file can be written without reading an existing one, which is the one route
that reaches no narrower file.

## Conventions

- **File headers**: as the dotfiles repository's `AGENTS.md` describes;
  `XXInsertHeader` generates one. Markdown splits the three: `spdx:` is a
  frontmatter key, the box an HTML comment beneath the frontmatter and the
  modeline an HTML comment on the last line, all rendered by
  `util.header.frontmatter`, the only description of that shape: copy a sibling
  or call it rather than assembling one by hand.
- **Indentation**: owned by `.editorconfig`, 4 spaces except 2 for `*.md` and
  `*.scm`, and Lua additionally by `luafmt`'s `max_line_width = 80`.
- **Lua annotations vs. `luafmt`**: two habits exist because the formatter will
  otherwise silently undo the annotation.
  `repository-refactor/establishment/util.md` states both with their reasons,
  and they apply to Lua anywhere in this directory, not only under
  `lua/util/`. `luafmt` also drops the opening parenthesis of a grouped type in
  a doc comment, as in `(integer | string)[]`; write such a type without one.
- **Commit messages**: the `nvim` scope. The scopes of nvim-config's history,
  `spec`, `util` and the rest, are not accepted.
- **No AI co-author trailers**: do not add a `Co-Authored-By: Claude ...` (or
  similar) trailer unless explicitly asked to, on that specific commit.

## Behaviours no gate covers

Four things are asserted only as far as a headless process can reach, so a
regression in them is silent and has to be looked at. All four were confirmed
by hand in a live Neovim on 2026-09-27, which is what makes them a baseline
rather than an open question; re-check the relevant one after touching it.

They are the statusline's colours and its truncation from the left, the
`gitcommit` header overflow, `<leader>.` returning the same scratch buffer
after a restart, and which-key's group labels. Each is described where it
belongs: `lua/util/statusline.lua`, `repository-refactor/establishment/filetype.md`,
`lua/spec/snacks.nvim.lua` and `lua/spec/which-key.nvim.lua` respectively.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
