---
ctime: 2026-12-10
mtime: 2026-12-10
spdx: GPL-3.0-only
title: nvim-config Reintegration Design
description: >-
  Bringing chewygumxx/nvim-config, with its history, back into this repository
  as chezmoi source state under home/dot_config/nvim, in place of the external
  that cloned it into ~/.config/nvim.
tags:
  - dotfiles
  - chezmoi
  - nvim
  - specification
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/docs/spec/2026-12-10_nvim-config-reintegration-design.md
   -
   -->

# nvim-config Reintegration Design

Status: implemented, 2026-12-10 (PR #14, with #15 and #16), as the notes at
the end record; applied on chewytop, and `chewygumxx/nvim-config` archived.

## Intent

The Neovim configuration lives in `chewygumxx/nvim-config`, and
`home/.chezmoiexternals/nvim-config.toml.tmpl` clones it whole into
`~/.config/nvim` on every host. It has its own commitlint, Husky hooks,
workflows, Bun packages and mise configuration, all of which this
repository has since standardised on shared-config. Zsh made the same move
on 2026-11-09 (PR #3): a history-preserving merge, then a commit fitting the
files to chezmoi, then fixes. This change follows it.

## Decisions

Made by the user on 2026-12-10, each from options with their trade-offs:

1. **Deployment**: chezmoi copies of the files, as for Zsh, with the
   tracked state Neovim writes at run time sent back to the source
   checkout. Rejected: plain copies kept in step by `chezmoi re-add`, and
   `~/.config/nvim` as a symlink into the checkout, which would make the
   live configuration follow whatever branch the checkout has.
2. **Toolchain**: the tools the checks need are pinned in `.config/mise/`;
   the editor toolchain mason would otherwise fetch moves to the global
   mise configuration, as `home/dot_config/mise/conf.d/nvim.toml`, its pins
   replacing the global configuration's `latest` entries for the same tools.
   Rejected: keeping it as a `mise.toml` beside the configuration, active
   only inside `~/.config/nvim`, or keeping that file whole.
3. **History**: all of it, rewritten under `home/dot_config/nvim/`, each
   commit given an `Imported-from: chewygumxx/nvim-config@<id>` trailer
   that `.commitlintrc.mts` skips until the merge is on main. Rejected: one
   squashed commit.

## Design

### History

`git filter-repo` rewrites nvim-config's `main` in a scratch clone:

- every path moves under `home/dot_config/nvim/`;
- the one Git LFS object, `spell/en.utf-8.spl`, replaces its pointer in
  every commit, so this repository needs no LFS, and a host needs no
  `git-lfs` to deploy it. `.gitattributes` keeps its LFS line in the old
  commits, and loses it in the first commit after the merge;
- every commit gains the trailer, after any trailers it has. Commit ids
  that messages mention are rewritten to the new ids, as `filter-repo`
  does by default.

A merge commit, `chore(nvim): Reintegrate nvim-config`, joins it to the
branch with `--allow-unrelated-histories`. The pull request is merged with
a merge commit, never squashed.

CI lints every commit between a pull request's base and head, and 350 of
the 699 fail this repository's rules, mostly on scopes such as `spec` and
`util`. The exemption is temporary, as the `skill` scope was for
agentic-library's history: once the merge is on main no later range
reaches those commits, and a commit retires it.

### Layout

`home/dot_config/nvim/` holds nvim-config's tree under the same names, so
the source directory is itself a working Neovim configuration: the test
runner, LuaLS, luafmt, selene and the generators all run from it, as they
did from the checkout. No name takes a chezmoi prefix: `exact_lua/` or
`dot_luarc.json` would break the module paths and the tools' discovery.

Dot files there are repository tooling, which chezmoi ignores by name:
`.luarc.json`, `.luafmt.toml`, `.tsqueryrc.json`, and a nested
`.gitignore`, `.gitattributes` and `.editorconfig` cut down to what the
directory needs. `home/dot_config/nvim/.chezmoiignore` keeps the other
repository-only files out of `~/.config/nvim`: `AGENTS.md`, `README.md`,
`docs/`, `tests/`, `scripts/`, `types/`, `repository-refactor/` and the
selene files. What deploys is what Neovim reads: `init.lua`, `lua/`,
`lsp/`, `queries/`, `snippets/`, `spell/`, `doc/` and `lazy-lock.json`.

nvim-config's own tooling goes, replaced by this repository's: its
`package.json`, `bun.lock`, `bunfig.toml`, `tsconfig.json`,
`.commitlintrc.mts`, `.husky/`, `.github/`, `.repo-metadata.jsonc`,
`.biome.jsonc`, `.prettierignore`, `.yamllint.yaml`, `.tombi.toml`,
`.moxide.toml`, `.mcp.json`, `.worktreeinclude`, `LICENSE` (the same
GPL-3.0 text as this repository's) and `mise.toml`.

### Tracked state written at run time

The configuration assumes `stdpath("config")` is a checkout: lazy.nvim
writes `lazy-lock.json` there after an update, and `zg` writes
`spell/en.utf-8.add` there. A chezmoi copy would take those writes, and
the next apply would overwrite them without asking, since chezmoi only
prompts for a file it wrote and then saw change.

`lua/util/checkout_dir.lua.tmpl`, rendered on deployment only, returns
the source directory chezmoi deployed from. `util.checkout`, a tested
module, returns that directory when it exists and `stdpath("config")`
otherwise, and three places use it: lazy.nvim's `lockfile`, `'spellfile'`,
and the fallback `.markdownlint-cli2.jsonc` that nvim-lint passes when a
buffer's project configures no markdownlint, whose `extends` resolves
against the checkout's `node_modules`. So `:Lazy update` and `zg` leave a
diff in the checkout, to be committed; the copies chezmoi deploys are read
only when there is no checkout.

### Pruning and the transition

A file deleted from the source stays in `~/.config/nvim` until something
removes it, and here a stale file is live: `util.lsp` enables every server
in `lsp/`, and lazy.nvim imports every module in `lua/spec/`. `exact_` would
prune, but renames the directory. Instead,
`home/dot_config/nvim/.chezmoiremove` is a template that lists every path
under `~/.config/nvim` that the source lacks, under its own name or with
`.tmpl`, and `.chezmoiignore` does not protect. Per-host files, `.env*`
and `*.local.*` as nvim-config's `.gitignore` named them, and the compiled
`spell/*.add.spl`, are ignored, so kept.

Each host has a checkout in `~/.config/nvim` today, which the template
leaves alone while its `.git` exists.
`home/.chezmoiscripts/run_before_retire-nvim-checkout` retires it before
an apply: when the checkout has no uncommitted change, stash, or commit on
no remote, it deletes the tracked files and `.git`, so the apply writes the
copies and the next apply prunes what is left, such as `node_modules/`.
Otherwise it fails the apply, naming what would be lost. chewytop's
checkout holds 73 uncommitted spell words, which come into the source
first.

### Checks

| Check                                     | Where                         |
| ----------------------------------------- | ----------------------------- |
| luafmt, selene on Neovim's Lua            | hk step `nvim`                |
| ts_query_ls format and lint on `queries/` | hk step `nvim-queries`        |
| LuaLS typecheck, annotation coverage      | hk step `nvim-types`, CI only |
| `doc/` and `docs/` match the generators   | hk step `nvim-docs`, CI only  |
| The mini.test suite                       | `mise run test:nvim`          |
| Deployed paths, pruning                   | `mise run test:chezmoi`       |
| Retiring a checkout                       | `mise run test:nvim-checkout` |

The `lua` step, luafmt and luacheck, excludes `home/dot_config/nvim/`,
which selene lints. The whole-project steps join `extraPreCommitSkip`, as
the shared ones do, and the docs step fixes by regenerating. The suite
runs against pinned mini.test and lazy.nvim, cloned into Neovim's data
directory only when absent, as nvim-config's workflow did. Neovim's own
nightly run is not carried over.

### Toolchain

`.config/mise/config.toml` pins Neovim 0.12.5, LuaLS, selene,
ts_query_ls and `emmylua_doc_cli` at nvim-config's versions, beside the
luafmt it already has. The editor toolchain, language servers, linters,
formatters, debug adapters and ctags, moves to
`home/dot_config/mise/conf.d/nvim.toml`, and the global `config.toml`
drops the entries it supersedes: `lua-language-server`, selene, tombi,
shellcheck, shfmt, yamllint, `markdownlint-cli2` and biome. Neovim itself
stays with the host's package manager.

### Documentation

`home/dot_config/nvim/AGENTS.md` and `README.md` stay beside the source,
corrected for this repository: its commit scope is `nvim`, its hooks and
CI are this repository's, and the skills it names were deleted from
nvim-config on 2026-11-21. The two dated records in
`repository-refactor/` move to `docs/spec/` and `docs/plan/`;
`repository-refactor/establishment/` stays until nvim's documentation
layout settles. File headers take this repository's slug and paths.

## Implementation Notes

Found while implementing, 2026-12-10:

- hk 2.14's own Pkl evaluator resolves none of hk-config's hidden
  properties, so `extraPreCommitSkip` cannot add `nvim-types` and
  `nvim-docs` to the pre-commit hook's skip list. `.config/hk.pkl`
  restates the hook, with hk-config's list written out.
- `emmylua_doc_cli` 0.25.1 rendered Neovim's `Range` alias by name on
  some runs and expanded on others, so `docs/` differed between runs.
  `scripts/gendoc.lua` writes it by name.
- nvim-config's `main` failed its own annotation coverage check, on an
  `any[]` parameter in `util.treesitter`; it is typed as a tuple now.
- The `nvim` step keeps selene off `types/`, as nvim-config's pre-commit
  hook did, and `scripts/check-nvim-docs` regenerates in a copy of the
  directory, so the check writes nothing.
- Where hk-config pins a tool the editor also uses, the global
  `conf.d/nvim.toml` takes its key and version: tombi rises from 1.5.5
  to 1.11.3, and shuck from 0.2.3 to 0.2.7.
- `home/dot_config/nvim/repository-refactor/establishment/github.md` and
  `repo-metadata.md`, about nvim-config's workflows and repository
  metadata, went with them.

Found once the pull request ran in CI, 2026-12-10:

- CI's check runs the lint and the tests at once, and on a runner with no
  mini.test both called `scripts/nvim-deps`, which shared one staging
  directory. Each run now clones into its own and renames it into place.
- After the merge, the type check on main reported `no-unknown` on a
  local read from `vim.bo.formatexpr` that it had inferred on the pull
  request; #15 types it outright.
- #16 retired the commitlint exemption once #14 was on main.

## Out of Scope

- Archiving `chewygumxx/nvim-config` on GitHub, and pushing its 30
  unpushed commits there first, which are the user's to do.
- Restoring the per-subsystem skills nvim-config deleted.
- Renaming `doc/nvim-config.txt` or its help tags.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown: -->
