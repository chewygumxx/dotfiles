<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/AGENTS.md
   -
   -->

# Repository Agentic Instructions

[`README.md`](./README.md) describes the repository and its layout: read
it first. Rules for one area live beside it, as in
`home/dot_config/zsh/AGENTS.md` and `tests/AGENTS.md`, or in a skill.

## mise Is the Authority

`.config/mise/` states which development tools this repository has and
which one owns which concern. Consult it before reaching for a tool, run
work through its tasks rather than the tools behind them, and change it,
not a script elsewhere, to change what a task does.

- `mise tasks` lists every task, and `mise run <task> --help` its flags.
- `config.toml` holds what is needed before the packages install, and
  what this repository does differently.
- `conf.d/` links the files the `@chewygumxx` configuration packages
  ship: the standard tasks, the `cgxx:` templates they extend, and the
  tools they pin. The packages come with the collections in
  `package.json`.
- `tasks/*.task.toml` holds this repository's own tasks, and
  `tests/**/tasks.toml` the map of its tests. A task named as a shipped
  one replaces it.

| Concern                | Task                    | Done by                                                 | Configured by                              |
| ---------------------- | ----------------------- | ------------------------------------------------------- | ------------------------------------------ |
| Tools, environment     | `mise install`          | mise                                                    | `.config/mise/`                            |
| Packages, provisioning | `install`, `setup`      | Bun, then each package's `setup:*` step                 | `package.json`, `bun.lock`                 |
| Python tools           | `setup:python`          | uv, into `.venv/`; chezmoi's script installs them       | `pyproject.toml`, `uv.lock`                |
| Lint and format        | `lint`, `format`        | hk: hk-config's steps, `lua`, `zsh`, `nvim-*`, `python` | `.config/hk.pkl`                           |
| Tests                  | `test`, `test:*`        | the chezmoi checks, Bun, and mini.test                  | `.config/mise/tasks/`, `tests/`            |
| What CI runs           | `check --all`           | `lint` and `test`                                       | `.github/workflows/`                       |
| Commits                | `commit`, `commit:lint` | commitizen and commitlint                               | `.commitlintrc.mts`                        |
| Spelling               | `words:add`             | CSpell                                                  | `.config/cspell.json`                      |
| Agent skills           | `skills`                | the skills CLI, then `scripts/link-skills`              | `skills-lock.json`, `skills/`              |
| Dependency source      | `vendor`                | chezmoi, from archives, into `vendor/`                  | `package.json`'s `vendorSources`           |
| Worktrees              |                         | worktrunk, running `mise install` in each               | `.config/overlay/wt.toml`                  |

Each tool reads a shared configuration from its `@chewygumxx` package,
which the file named here extends or imports; a setting of this
repository's own goes in that file. Some files are written, never edited:

- `.shellcheckrc`, `.editorconfig-checker.json` and `.config/wt.toml`,
  from the shared file and its overlay in `.config/overlay/`: edit the
  overlay, then run `mise run format`.
- `.config/vendor.lock.toml`, the commits and archives of the sources
  the `vendorSources` lists of `package.json` and the packages declare,
  by `mise run vendor`, which downloads what it locks.
- `skills-lock.json`, by `mise run skills`.
- `uv.lock`, by `uv lock`, which `uv add` and `uv remove` run.
- `home/dot_local/share/man/man1/*.1`, the Python tools' man pages, from
  their click commands by `mise run format`.

## Working in the Source

- **chezmoi**: the `managing-dotfiles-with-chezmoi` skill covers the
  source state, templates and applying; `new-dotfile` is the checklist for
  bringing a file or a tool's directory under it.
- **Never `chezmoi apply` against the real home to test a change.** Use
  the `chezmoi-sandbox` skill, which applies into a throwaway directory
  with scripts excluded.
- **Paired dot files**: a `.luacheckrc` beside a `dot_luacheckrc`, and
  the like, is a tracked symlink to it. Edit the `dot_` file, and never
  delete either or turn the link into a copy; `README.md` explains.
- **Environment variables**: one that more than one consumer needs is
  defined once, in `home/.chezmoidata/environment.toml`, and never set by
  hand in a consumer. Read the `managing-session-environment` skill before
  changing one.
- **Browsers**: read the `web-browsers` skill before touching Firefox,
  ungoogled-chromium or their extensions.
- **Python tools**: one package, `pyproject.toml`'s, with its source in
  `src/dotfiles/` and a command per `[project.scripts]` entry. A
  new Python tool joins it, never `home/dot_local/bin/`: chezmoi deploys
  none as a file, and its script
  `home/.chezmoiscripts/run_onchange_after_python-tools-install.tmpl`
  installs the package with `uv tool install` whenever it changes. Ruff
  and ty read `.config/ruff.toml` and `.config/ty.toml`, given to them
  explicitly; `pyproject.toml` holds no `[tool.ruff]` or `[tool.ty]`.
- **Neovim**: `home/dot_config/nvim/` keeps its deployed names, never a
  chezmoi prefix, and its own rules in its `AGENTS.md`. Lazy.nvim's
  lockfile and the spell word list are written there at run time:
  commit what `:Lazy update` or `zg` changes.
- **Externals** take their `refreshPeriod` from
  `home/.chezmoidata/externals.toml`.
- **`root/`** is reference only: nothing applies it.

## Skills and Sources

`mise run skills`, which every install runs, links the skills into
`.agents/skills/`, which Codex reads, and `.claude/skills/`, which Claude
Code reads. Both directories are generated and ignored.

- The packages' skills come through the skills CLI and are recorded in
  `skills-lock.json`. After a package bump changes them, run
  `mise run skills` and commit the lock; when the CLI refuses a stale
  lock, `CGXX_SKILLS_UPDATE=1 mise run skills` rewrites it.
- This repository's own skills have their source in `skills/<name>/`,
  which `scripts/link-skills` links. Write a new one there, never under
  `.agents/skills/`, then run `mise run skills`. They are not in the lock:
  never `skills add` or `skills remove` one, as `remove` deletes the
  source of a skill added from a local path. The `authoring-agent-skills`
  skill covers writing one.

`vendor/` holds the source of the tools this repository pins, at the
pinned versions: hk, mise, usage, worktrunk, chezmoi and luafmt's
emmylua-analyzer-rust. Setup restores it from the lock, and from a cache
every worktree shares. Read it rather than guessing at a tool's
behaviour.

## Conventions

### Commit Granularity and Message Linting

Continuously granularly commit as you work. Compose single-line commit
messages whenever appropriate. If the granular commit considerably
warrants further context than what a single-line commit message can
provide, then include such within the commit message body.

- Commit messages are Conventional Commits, checked by commitlint
  against `.commitlintrc.mts`. The types come from
  `@chewygumxx/commitlint-config`. Headers stay within 50 characters and
  body lines within 72; start or sentence case is a warning.
- `.commitlintrc.mts` lists the scopes, such as `zsh`, `hypr`, `systemd`
  and `agent`, for instructions and skills. A scope is optional, and two
  join with a slash, as in `feat(zsh/hypr): ...`. Add a new scope before
  its first scoped commit, as the `new-dotfile` skill describes.
- A merge commit's header is checked too: keep a pull request's title
  short enough for the `(#N)` GitHub appends to it.
- `mise run commit` opens the commit prompt with the same types, scopes
  and limits.

### Standard File Header

Nearly every tracked file starts with an editor modeline, an
`SPDX-License-Identifier` line, and a boxed comment giving the repository
slug and the file's repository-relative path, such as
`::: :/home/dot_config/wezterm/wezterm.lua`, in the comment syntax of the
file's language. Markdown opens with an HTML comment with the path and
ends with the modeline, with no YAML frontmatter, save a skill's, which
its clients read; `REUSE.toml` gives its licence. Copy the header of a
sibling of the same type. CI syncs the headers on pushes to `main` and on
pull requests from this repository, committing corrections as
`chore: Sync header metadata`.

A chezmoi template's header is template comments, whose `*/ -}}` REUSE
would read into the licence: the SPDX line sits between
`{{- /* REUSE-IgnoreStart */ -}}` and `{{- /* REUSE-IgnoreEnd */ -}}`, and
`REUSE.toml` gives the licence instead. A file copied or derived from
another project keeps that project's licence: its header names it, and an
annotation in `REUSE.toml` names it and the copyright holders, with the
licence's text in `LICENSES/`. Others' images and sounds, which this
repository cannot license, are `LicenseRef-NotLicensed`. `mise run lint`'s
`reuse` step checks every file has both.

### Indentation

Per `.editorconfig`, 4 spaces by default and 2 for `*.md`, LF line
endings, trailing whitespace trimmed and a final newline.

### Repository Metadata

`.repo-metadata.jsonc` holds the GitHub repository's description, topics
and licence. CI applies it on every push to `main`, so edit those
settings there, never in GitHub's web interface: the next push silently
reverts a web edit.

## Hooks and CI

`mise install` installs the Git hooks. The pre-commit hook lints the
staged files; the commit-msg hook runs commitlint.

### Shared verification practice

The `ci-verification` section that `.config/sections.toml` names holds the
paragraph below, and `mise run format` keeps it current: edit around it,
never inside.

<!-- section:ci-verification -->
Let the hooks run and fix reported failures. During development, run the
smallest check that exercises the change. Leave routine full verification
to CI. When a job fails, identify which check failed and reproduce it
where supported.
<!-- /section:ci-verification -->

### Repository checks

Here, every push to `main` and every pull request runs
`mise run check --all`: each lint step over every file, Zsh's included,
and every test. This repository disables `lint-format`. Push rather than
run it first, watch the run with `gh run watch`, and fix what it reports
in a further commit. Reproduce a test with `mise run test:<subject>`, a
lint step with `mise run lint --all --step <name>`, and the workflow
with `mise run act`.

- The `lua` step formats and checks Lua with luafmt and the nearest
  `.luacheckrc`; the `zsh` step runs `zsh -n` and shuck on Zsh source.
  Chezmoi's `symlink_*` files hold paths, and no step reads them.
- The `python` step lints and formats the Python package, `src/`,
  with Ruff, and `python-types` checks its types with ty, in the
  package's environment, which `uv run` syncs. Each is configured in
  `.config/`, where neither looks by itself. `python-man` fails a man
  page left out of date: Git shows `git <tool> --help` as one.
- Neovim's configuration keeps its own tools: the `nvim` step runs
  luafmt and selene, `nvim-queries` ts_query_ls, and `nvim-types` and
  `nvim-docs`, which the pre-commit hook leaves to CI, LuaLS and the
  docs generators. hk-config's `extraPreCommitSkip` cannot add to the
  pre-commit hook under hk's own Pkl evaluator, so `.config/hk.pkl`
  restates that hook.
- ShellCheck and shfmt apply to the repository's tooling, not to
  `home/`, `root/` or `skills/`; Biome to everything outside `home/` and
  `root/`. The Markdown steps apply to the root documents, `skills/`,
  `tests/` and `docs/`' living pages; deployed files and `docs/`' dated
  records keep their own formats.
- `tests/AGENTS.md` describes the tests and their map. For one section of
  the environment check, run
  `mise exec -- .github/scripts/check-environment zsh`.
- CI runs `mise run check --all` on a checkout with its full history,
  with Zsh and luacheck installed from apt.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
