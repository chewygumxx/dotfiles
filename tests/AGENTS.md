---
title: Tests
description: >-
  How the tests under tests/ are laid out and mapped to mise tasks.
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/tests/AGENTS.md
   -
   -->

# Tests

`mise run test` runs every test: the chezmoi checks in `.github/scripts/`,
the Neovim configuration's own mini.test suite, and, in one Bun process,
every `*.test.mts` under `tests/`. The `mapping-tests` skill sets out
the rules below in full.

## Layout

- A subject's tests live in `tests/<subject>.test.mts`, at most 20 KiB.
- Past that, or with several parts, the subject becomes a directory,
  `tests/<subject>/`: one `<part>.test.mts` per script or module, and
  beside them what they share, such as `harness.mts`, the stand-ins and
  the directory's own `tasks.toml`.
- Only a test file's own name carries `.test.`; Bun finds tests by it.

## The map

Each test file, and each chezmoi check, has exactly one mise task, so
`mise tasks ls --tag covers:<path>` finds the tests of any path. The
Neovim suite, under `home/dot_config/nvim/tests/`, is one task,
`test:nvim`; its own conventions are beside it.

- `tests/tasks.toml` maps single files and the chezmoi checks;
  a directory's `tasks.toml` maps its parts, under a `test:<subject>`
  that only depends on them.
- A task is `test:<subject>` or `test:<subject>:<part>`, runs its one
  file by path (`bun test ./tests/...`), and is tagged `test` and
  `covers:<path>` for every path the file runs or reads, directly or
  through what that path sources or calls.
- No task has `sources` or `outputs`: mise would skip it when its files
  are unchanged, though a test breaks on more than its files.
- `test` never depends on a `test:` task, which would run it twice.

When a script under test starts or stops sourcing or calling another,
list its tests with `mise tasks ls --tag covers:<script>` and update
their `covers:` tags. Adding, moving or deleting a test file changes its
task to match.

## The coordinating-agents harness

`tests/coordinating-agents/harness.mts` runs the skill's scripts from a
fresh temporary root per test. A test file calls `sandbox()` once, at its
top: Bun loads the harness once for every file, so hooks registered on
load would reach only the first. `bin/` holds the stand-ins for herdr and
systemd-run, which take their cues from files in `$STUB`; `stand-ins/`
holds those copied beside the scripts they serve.

Stage a new test file with its task before committing: the pre-commit
hook lints only what is staged.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
