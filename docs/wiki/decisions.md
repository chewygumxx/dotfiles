---
ctime: 2026-11-03
mtime: 2026-12-10
spdx: GPL-3.0-only
title: Decisions
description: >-
tags:
  - docs
  - decisions
---

<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/docs/wiki/decisions.md
   -
   -->

# Decisions

[Docs Home](./../README.md)

This document records significant decisions that have shaped the project or
continue to guide its development. Each entry preserves the circumstances,
alternatives, rationale, consequences, and supporting evidence behind a
decision, together with its current standing.

The purpose of this document is to preserve **why decisions were made**, not
to duplicate descriptions of their implementation. Reference documentation
describes the project's current state; this document traces the decisions
behind it and links to relevant documentation where appropriate.

Decisions are organised by subject, following the project's documentation
structure where one exists. Entries are derived from supporting records,
including specifications, design documents, implementation reports, roadmap
revisions, and explicitly documented directives.

Only decisions with meaningful architectural, operational, or strategic
implications belong here. Minor implementation decisions remain in their
respective records.

## Entry Structure

Each decision is documented under a descriptive heading, followed by a list
of consistently ordered fields:

- **Context**: The circumstances, requirements, or constraints that
  prompted the decision.
- **Weight**: The documented or reasonably established trade-offs, risks,
  limitations, or consequences of the decision, including the potential
  cost of an incorrect choice. Distinguish recorded costs from
  independently identified risks.
- **Choice**: The decision made, including its date and decision-maker
  where documented. Neither authorship nor approval may be inferred solely
  from the existence of a specification or implementation.
- **Reason**: The documented rationale for the decision. Use
  `not recorded` when no rationale is available.
- **Status**: Present state of decision implementation.
- **Confidence**: Validity sentiment relative to implementation status and
  current information.
- **History**: Log of any subsequent revision, replacement, or reconsideration.
  Include relevant dates and reference subsequent decisions. Distinguish a
  decision's standing from its implementation status.
- **Alternatives**: Other approaches considered or rejected, including their
  documented trade-offs. State when no alternatives were recorded.
- **Sources**: Additional material relevant to decision and its interpretation,
  including links to current documentation where useful.

## Documentation Principles

Entries must remain faithful to their supporting records. Missing
information must be identified rather than inferred, reconstructed, or
presented as established fact.

Distinguish proposals from adopted decisions, recorded rationale from
subsequent interpretation, and documented authority from assumed approval.

When a decision changes, preserve its original context and identify the
subsequent decision responsible for the change. Do not silently rewrite
historical reasoning to reflect present circumstances.

Keep entries concise and focused on decision-making. Refer readers to
supporting records for implementation details, extended analysis, and
verification results.

## Repository Tooling

### Tooling From the Shared Config Collections

- **Context**: The repository depended on 33 packages, mostly by caret
  range, and pinned hk and the linters in `.config/mise/config.toml`,
  whose `[tools]` win over `conf.d/`, so its pins would hold hk-config's
  back.
- **Weight**: The collections pin some CLIs below the versions Dependabot
  had reached, listed in the [report][alignment]. Dependabot now bumps
  only the collections, so a CLI moves when shared-config releases one,
  and below 1.0.0 a collection's minor version may need changes here.
- **Choice**: Depend on the five collections, pinned exactly, and take
  the tool pins, tasks and Git hooks from their packages. 2026-12-10,
  chewygumxx, on review.
- **Reason**: shared-config's standard: one bump of each collection
  moves every configuration, CLI and skill together.
- **Status**: Implemented, `1f5ad95f` to `bba8c365`.
- **Confidence**: High.
- **History**: The packages were first adopted one by one on 2026-11-27,
  in `d182f383`.
- **Alternatives**: Keep the packages and pins one by one: rejected, as
  they repeated the collections' pins and could hold them back.
- **Sources**: [Shared config alignment][alignment];
  [shared-config](https://github.com/chewygumxx/shared-config).

### Repository Skills Linked Beside the Skills CLI

- **Context**: This repository's own skills live in `skills/`. The skills
  CLI links the packages' skills, but takes a skill from a path only
  through `skills add`, whose `skills remove` deletes the source.
  `.claude/skills/` held none of the repository's skills.
- **Weight**: The `skills` task differs from the shared `cgxx:skills` by
  one step, which a change to `cgxx-skills` could absorb.
- **Choice**: `mise run skills` runs the shared `cgxx-skills`, then
  `scripts/link-skills`, which links each `skills/<name>/` into
  `.agents/skills/` and `.claude/skills/`. 2026-12-10, chewygumxx.
- **Reason**: The skills CLI and its lock stay the means of syncing
  package skills, as shared-config's task design names them, and Claude
  Code gets the repository's skills.
- **Status**: Implemented, `25e24529`.
- **Confidence**: High.
- **History**: Before, the `skills:link` package script linked them into
  `.agents/skills/` alone.
- **Alternatives**: Dropping the skills CLI for one link script: simpler
  and without a lock, but apart from `cgxx:skills`. A workspace package
  holding the skills: each edit to one would leave the lock stale.
- **Sources**: [Shared config alignment][alignment].

### No Release Please

- **Context**: shared-config's standard template ships Release Please.
- **Weight**: Should the repository come to publish packages under
  `packages/*`, releases need setting up then.
- **Choice**: Not adopted. 2026-12-10, chewygumxx.
- **Reason**: The repository publishes nothing to version.
- **Status**: Not implemented, by this decision.
- **Confidence**: High while nothing is published.
- **History**: Proposed in review for a future `packages/*`, then
  declined the same day.
- **Alternatives**: A manifest with no packages, acting once
  `packages/*` exists.
- **Sources**: [Shared config alignment][alignment].

[alignment]: ../report/2026-12-10_shared-config-alignment.md

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
