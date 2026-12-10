---
ctime: 2026-11-05
mtime: 2026-12-10
spdx: GPL-3.0-only
title: Documentation Agentic Instructions
description: >-
  Agentic instructions supplementary to `docs/README.md` detailing repository
  documentation convention and practice.
tags:
  - docs
  - agents
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/docs/AGENTS.md
   -
   -->

# Documentation Agentic Instructions

[`README.md`](./README.md) sets out the layout, the naming of records and
the form of a page; read it first.

## Record Index

[`wiki/records.md`](./wiki/records.md) links every record under `docs/`,
under its subject. Add a new record there in the same commit:
`mise run test:docs`, and so CI, fails on a record the index misses or a
link that leads nowhere.

## Records Keep Their Form

A dated record keeps the form and the path it was written with, and the
Markdown steps do not check it. When the repository moves on, prefer a
new record, or a correction to the living page that describes the
present, over rewriting an old one.

## Decisions

A decision with architectural, operational or strategic weight goes in
[`wiki/decisions.md`](./wiki/decisions.md), in the fields that page sets
out, citing the records and commits behind it. Never infer who decided
or approved something from a record or a commit alone.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
