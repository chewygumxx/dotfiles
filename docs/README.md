---
ctime: 2026-11-05
mtime: 2026-12-10
spdx: GPL-3.0-only
title: Documentation
description: >-
  The records behind this repository's larger changes, and the living
  pages that index and explain them.
tags:
  - docs
  - readme
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/docs/README.md
   -
   -->

# Documentation

The records behind this repository's larger changes: what was researched,
specified, planned and found. The repository's own description is its
[README](./../README.md).

## Navigation

- [Record Index](./wiki/records.md): every record, by subject.
- [Decisions](./wiki/decisions.md): decisions made, changed, and why.
- [Questions](./wiki/questions.md): short answers, linking where each
  subject is explained.
- [Troubleshoot](./wiki/troubleshoot.md): symptoms, their causes and
  their fixes.
- [To Do](./todo.md): the living task list.
- [Agentic Instructions](./AGENTS.md): the rules for keeping these pages.

## Layout

| Path        | Holds                                                         |
| ----------- | ------------------------------------------------------------- |
| `spec/`     | Specifications of a change, usually composed after research   |
| `plan/`     | The implementation strategy for a specification               |
| `report/`   | Rationale, rulings, verification and testing of a change      |
| `note/`     | Research, conversations and approaches kept for reference     |
| `deferred/` | Matters left for later, usually minor                         |
| `wiki/`     | Living pages by subject, linking the records as evidence      |
| `todo.md`   | The living task list; an item goes when it is done            |
| `README.md` | This overview: it points the way rather than detailing        |

## Records and Living Pages

A record is a dated file under `spec/`, `plan/`, `report/`, `note/` or
`deferred/`, named `YYYY-MM-DD_<abbreviated-title>.md` by the date it was
created. It keeps the form it was written in, and the Markdown steps do
not check it. Every record is listed in the
[record index](./wiki/records.md), which `mise run test` checks.

The living pages, `README.md`, `AGENTS.md`, `todo.md` and `wiki/`, take
stable names without a date, and change as the repository does. The
Markdown steps check them: lines of at most 80 characters, inline code
included, so a long command goes in a fenced block, and Markdown links,
never `[[...]]` wiki links.

Every page opens with YAML frontmatter (`ctime`, `mtime`, `spdx`,
`title`, `description`, `tags`) and the HTML comment naming its path:
copy both from a sibling, and bump `mtime` when you edit. The `headers`
step checks the path.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
