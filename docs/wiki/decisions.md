---
ctime: 2026-11-03
mtime: 2026-12-30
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

## Neovim Configuration

### Deployed as Copies, Writing Back to the Checkout

- **Context**: `chewygumxx/nvim-config` came back into the repository on
  2026-12-10. Until then an external cloned it into `~/.config/nvim`,
  and the configuration assumed `stdpath("config")` was a checkout:
  lazy.nvim writes its lockfile there, and `zg` the spell word list.
- **Weight**: chezmoi overwrites a pre-existing file without asking, and
  prompts only for one it wrote and saw change, so a copy would lose
  those writes. Writing back makes the live configuration read state
  from the checkout, whatever branch it has.
- **Choice**: chezmoi copies of `home/dot_config/nvim/`, under their
  deployed names; the lockfile, `'spellfile'` and the markdownlint
  fallback go to the checkout through `util.checkout`. A template prunes
  what the source lacks. 2026-12-10, chewygumxx, from options an agent
  set out.
- **Reason**: Not recorded beyond the choice; the copies follow Zsh's
  reintegration of 2026-11-09.
- **Status**: Implemented, `f924bb2c` (#14); applied on chewytop.
- **Confidence**: Medium until chewytele has applied it.
- **History**: None.
- **Alternatives**: Plain copies, kept in step by `chezmoi re-add`;
  `~/.config/nvim` as a symlink into the checkout, which makes the live
  configuration follow the checkout's branch.
- **Sources**: [Reintegration design][nvim].

### The Editor Toolchain in the Global mise Configuration

- **Context**: nvim-config's `mise.toml` pinned both its checks' tools
  and the language servers, linters and formatters the editor starts,
  which mason fetches elsewhere and Termux can only get through mise.
- **Weight**: Their pins replace the global `latest` for the same
  tools, so those stop moving on their own.
- **Choice**: The checks' tools in `.config/mise/`; the editor's in
  `home/dot_config/mise/conf.d/nvim.toml`, following hk-config's key and
  version where it pins the same tool. 2026-12-10, chewygumxx, from
  options an agent set out.
- **Reason**: Not recorded beyond the choice.
- **Status**: Implemented, `f924bb2c` (#14).
- **Confidence**: High.
- **History**: None.
- **Alternatives**: The editor's tools in a `mise.toml` beside the
  configuration, active only inside `~/.config/nvim`; or that file whole.
- **Sources**: [Reintegration design][nvim].

### nvim-config's History Merged, Exempt From commitlint Once

- **Context**: 350 of nvim-config's 699 commits fail this repository's
  commitlint, mostly on scope, and CI lints every commit a pull request
  or push brings.
- **Weight**: Until it is retired, a message carrying the exact
  `Imported-from` trailer skips commitlint.
- **Choice**: All of it, rewritten under `home/dot_config/nvim/`, each
  commit with an `Imported-from: chewygumxx/nvim-config@<id>` trailer
  that `.commitlintrc.mts` skips until the merge is on main. 2026-12-10,
  chewygumxx, from options an agent set out.
- **Reason**: Not recorded beyond the choice; Zsh's history came the
  same way.
- **Status**: Implemented, `f924bb2c` (#14); the exemption retired once
  that was on main.
- **Confidence**: High.
- **History**: agentic-library's history came on 2026-12-10 under a
  temporary `skill` scope, retired after its merge.
- **Alternatives**: One squashed commit, leaving the history in
  nvim-config alone.
- **Sources**: [Reintegration design][nvim].

## Git Mirror Cache

### A Cache Nothing Depends On, Evicted Only Once Confirmed

- **Context**: Each new worktree vendors six tool repositories from
  GitHub at their pinned tags, and loses them on merge; a repository
  removed from `~/dev/` is downloaded whole when next cloned.
- **Weight**: Clones copy the borrowed objects, so the disk saving of
  shared objects is given up for the bandwidth saving. Every mirror
  fetches over SSH, so the daily timer needs a key in the agent, which
  the Proton Pass agent gives only with a person's approval. An upstream
  that deletes a tag leaves it in its mirror for good.
- **Choice**: Bare mirrors under `~/.cache/git/mirror/<host>/<path>.git`
  for GitHub, Gist, GitLab and Codeberg, keyed by identity, not address;
  `pinned` DevTool mirrors of the release tags pulled, at depth 1, and
  `full` ones of one's own repositories; clones by
  `--reference-if-able` and `--dissociate`, sharing no file; eviction
  after 90 days unused, only of what upstream confirms it still has.
  2026-12-26, chewygumxx, from questions an agent set out.
- **Reason**: The mirrors may be deleted at any time, as a cache should
  be; one repository by every spelling of its address has one mirror;
  no `:` in a path; SSH for simplicity.
- **Status**: Implemented: `git-mirror` and its timer, `e0731a9a` to
  `a2aaf788`; `cgxx-vendir`'s use of it in `@chewygumxx/vendir-config`
  0.3.0, adopted in `6184b9ef`.
- **Confidence**: High.
- **History**: Eviction weighed by storage use, a frecency model, was
  raised and set aside for now.
- **Alternatives**: `git clone --mirror`, which fetches every ref and
  pushes them all back; `--reference` without `--dissociate`, which makes
  every clone depend on its mirror; HTTPS for public repositories.
- **Sources**: [Design][mirror]; [implementation plan][mirror-plan].

### Python, Typed and Checked

- **Context**: `git-mirror` was a Bash script of nearly 800 lines, and
  retaining the commits that locks name ([#20][issue-20]) would add
  parsed requests, per-commit records and probe fetches to it. The issue
  asked for the port to Python as a change of its own, shown to change
  nothing before any behaviour did.
- **Weight**: Every host that runs it needs Python 3.12 or later. Arch
  and CI's Ubuntu have one; on Termux, where the script is deployed but
  runs on no timer, `git mirror` fails without one, as a consumer already
  allows for. Each run starts an interpreter, some milliseconds slower
  than Bash.
- **Choice**: One typed script at the same chezmoi path, with nothing
  beyond the standard library, every command run as a list of arguments
  and every lock taken with `fcntl.flock`; linted and formatted by Ruff,
  its types checked by ty. The Bash script is kept unchanged in
  `tests/git-mirror/reference/` until the retention change, and each test
  runs against both. Requested in [#20][issue-20]; the two stacked pull
  requests, the reference, and Ruff and ty chosen on 2026-12-30 in answer
  to an agent's questions.
- **Reason**: The issue's: typed Python, argument-vector Git calls and
  `fcntl.flock`, with the commands, cache layout, timeouts, clone
  fallback and service environment preserved. Ruff and ty each read
  chezmoi's extensionless name when given it, and mise installs each as
  one binary.
- **Status**: Implemented: `6c1dfc42` to `de9b56a5`; the Bash reference
  retired in `9a3e5ea3`.
- **Confidence**: High.
- **Alternatives**: Keeping Bash; mypy, which runs in a Python
  environment, and basedpyright, which runs on Node.js.
- **Sources**: [#20][issue-20]; [design][mirror].

### Locked Commits Kept Under Private Refs

- **Context**: Two worktrees' locks named different commits behind one
  floating tag, `chewygumxx/.github@v1`. A `pinned` mirror held only the
  tag's latest commit, so a restore at the older lock went to upstream
  each time ([#20][issue-20]).
- **Weight**: A kept commit stays until 90 days unused and confirmed
  upstream, so a mirror can hold commits no tag names. Confirming one
  costs a connection per commit, fetching it alone at depth 1. A server
  that refuses IDs and offers no hint that brings the commit leaves it
  unobtainable from the cache.
- **Choice**: `fetch --commit` keeps each full commit ID asked for under
  `refs/git-mirror/commits/<id>`, outside every refreshed or pruned
  refspec, with its own use record; a hint serves only if it brings the
  very commit; eviction confirms a commit by fetching it by ID into a
  scratch repository. Requested in [#20][issue-20]; the probe chosen on
  2026-12-30 in answer to an agent's question, over confirming only
  commits a listed ref points at.
- **Reason**: Not recorded beyond the issue's contract: never substitute
  a newer tip, keep what upstream availability leaves uncertain, and one
  mirror per repository. The probe confirms the commits behind moved
  tags, which a listing of refs cannot.
- **Status**: Implemented: `ec0340e0` and `69e81f7a`. `cgxx-vendir` does
  not yet ask for commits ([shared-config#148][vendir-148]).
- **Confidence**: High.
- **Alternatives**: Confirming a commit only when a branch or tag
  upstream points at it, which would keep commits behind moved tags
  forever; keeping a moved tag's old commit on every refresh.
- **Sources**: [#20][issue-20]; [commit retention design][retention].

[issue-20]: https://github.com/chewygumxx/dotfiles/issues/20
[alignment]: ./../report/2026-12-10_shared-config-alignment.md
[nvim]: ./../spec/2026-12-10_nvim-config-reintegration-design.md
[mirror]: ./../spec/2026-12-26_git-mirror-cache-design.md
[mirror-plan]: ./../plan/2026-12-26_git-mirror-cache.md
[retention]: ./../spec/2026-12-30_git-mirror-commit-retention-design.md
[vendir-148]: https://github.com/chewygumxx/shared-config/issues/148

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
