# vim:set expandtab shiftwidth=4 filetype=python:
# SPDX-License-Identifier: (0BSD OR CC0-1.0)

#
#
# ~chewygumxx/dotfiles.git
# ::: :/src/dotfiles/git_mirror/cli.py
#
#

"""git-mirror's command line. click defines it, and its help is what
`git mirror -h` prints and what the man page, git-mirror(1), is generated
from: see dotfiles.manpage."""

import os
import sys
from collections.abc import Callable, Iterable, Mapping
from typing import NoReturn

import click

from dotfiles import output, process
from dotfiles.git_mirror import cleanup as cleaning
from dotfiles.git_mirror import fetching
from dotfiles.git_mirror.identity import identity
from dotfiles.git_mirror.store import ROOT, Failure, Mirror, Ref, mirrors
from dotfiles.output import Format, Record

PROG = "git mirror"

SUMMARY = "a cache of bare Git repositories that clones and vendors borrow"

DESCRIPTION = """\
A cache of bare Git repositories that supplies objects to new clones and
to vendored sources, so that the same repository is not downloaded again
and again. Git runs it as git mirror, as it is on PATH.

The cache is never a dependency. A clone made with its help owns every
object it needs, nothing links back into the cache, and deleting the
cache, or any mirror in it, at any time costs only bandwidth.

Each repository has one mirror, whatever the spelling of its address: SSH
or HTTPS, with or without .git, a user, a port or capitals. Four hosts are
provided for: github.com, gist.github.com, gitlab.com and codeberg.org.
Any other address gets no mirror. Every mirror fetches over SSH, never
prompts, and gives up after a time limit.

A mirror is full, with every branch and tag at full history, or partial,
with only the refs asked for, at the depth it was made with. Either keeps
each commit asked for by its ID through every refresh and prune, until
cleanup confirms that upstream still has it."""

# The sections that follow the commands, in the help and the man page.
SECTIONS: Mapping[str, str] = {
    "OUTPUT": """\
fetch, list, info and cleanup print text for a person to read, which may
change. --json prints one JSON document instead, whose "version" changes
only when a reader must know of it, with "ok" false on a failure: the
format for a program. --porcelain prints records of "<key> <value>"
lines, apart by an empty line, and -z ends each line with a NUL instead,
and each record with another. They are ill-advised, kept only for a caller
desperate for compatibility: every value is an untyped string, an absent
one "-", and without -z a newline in a value breaks the format.""",
    "EXIT STATUS": """\
0 on success; 1 on a failure, reported on standard error, such as a ref
that could not be had or one cleanup kept; 2 on a usage error.""",
    "FILES": """\
${XDG_CACHE_HOME:-$HOME/.cache}/git/mirror/ holds the cache: CACHEDIR.TAG,
so that backup tools skip it; <host>/<path>.git/, one bare mirror per
repository; and .locks/, a lock file per mirror. A mirror records itself
in its own config, under mirror.* and mirror-ref.*.""",
    "SEE ALSO": """\
git-clone(1), git-fetch(1), git-mirror.service, and the git mirror cache
design in the dotfiles repository's docs/spec/.""",
}

HELP = {"help_option_names": ["-h", "--help"], "max_content_width": 79}

# Usage in Git's own form, <placeholder> and [<optional>], not click's.
OPTIONS = "[<options>]"


class Option(click.Option):
    """An option whose help names a --<x>/--no-<x> pair as Git does, as
    --[no-]<x>."""

    def get_help_record(self, ctx: click.Context) -> tuple[str, str] | None:
        record = super().get_help_record(ctx)
        if record is None:
            return None
        names, help = record
        for primary in self.opts:
            negative = f"--no-{primary.removeprefix('--')}"
            if negative in self.secondary_opts:
                pair = f"{primary} / {negative}"
                names = names.replace(pair, f"--[no-]{primary[2:]}")
        return names, help


def epilog() -> str:
    return "\n\n".join(
        f"{title.capitalize()}:\n\n{body}" for title, body in SECTIONS.items()
    )


def warn(message: str) -> None:
    process.warn("git-mirror", message)


def fail(
    message: str, format: Format, document: Mapping[str, object]
) -> NoReturn:
    """Report a failure of the whole command, in the JSON document too if
    one was asked for, and exit with 1."""
    warn(message)
    if format is Format.JSON:
        output.emit(
            format, {"ok": False, "error": message, **document}, [], []
        )
    sys.exit(1)


# --------------------------------------------------------------------------
# Options shared by the commands
# --------------------------------------------------------------------------

type Decorator = Callable[[Callable[..., None]], Callable[..., None]]


def formats(command: Callable[..., None]) -> Callable[..., None]:
    """--json, --porcelain and -z."""
    for option in (
        click.option(
            "-z",
            "nul",
            is_flag=True,
            help="Porcelain records, each line ended by a NUL. Implies"
            " --porcelain; ill-advised, as it is.",
        ),
        click.option(
            "--porcelain",
            is_flag=True,
            help='Records of "<key> <value>" lines, for a caller that cannot'
            " parse JSON. Ill-advised: see OUTPUT.",
        ),
        click.option(
            "--json", "as_json", is_flag=True, help="One JSON document."
        ),
    ):
        command = option(command)
    return command


def verbosity(command: Callable[..., None]) -> Callable[..., None]:
    """--quiet and --verbose."""
    for option in (
        click.option(
            "--verbose/--no-verbose",
            cls=Option,
            default=False,
            help="Show each command git-mirror runs, and Git's progress.",
        ),
        click.option(
            "--quiet/--no-quiet",
            cls=Option,
            default=False,
            help="Print no text report, only errors.",
        ),
    ):
        command = option(command)
    return command


def chosen(as_json: bool, porcelain: bool, nul: bool) -> Format:
    try:
        return output.choose(json=as_json, porcelain=porcelain, z=nul)
    except ValueError as error:
        raise click.UsageError(str(error)) from None


def keyed(key: str, entry: Mapping[str, output.Value]) -> Record:
    """A porcelain record of an entry, led by the line of its `key`."""
    return [(key, entry[key]), *((k, v) for k, v in entry.items() if k != key)]


def describe(mirror: Mirror) -> dict[str, output.Value]:
    """What a report says of a mirror."""
    exists = mirror.exists()
    return {
        "identity": mirror.ident,
        "path": str(mirror.path),
        "exists": exists,
        "profile": mirror.profile() if exists else None,
        "depth": mirror.depth() if exists else None,
        "created": mirror.number("mirror.created") if exists else None,
        "fetched": mirror.number("mirror.fetched") if exists else None,
        "cloned": mirror.number("mirror.cloned") if exists else None,
    }


# --------------------------------------------------------------------------
# The commands
# --------------------------------------------------------------------------


@click.group(
    name=PROG,
    context_settings=HELP,
    options_metavar=OPTIONS,
    subcommand_metavar="<command> [<args>]",
    help=DESCRIPTION,
    epilog=epilog(),
    short_help=SUMMARY,
)
@click.version_option(
    package_name="dotfiles", prog_name=PROG, message="%(prog)s %(version)s"
)
def cli() -> None:
    pass


@cli.command(
    options_metavar=OPTIONS,
    short_help="Fetch into a mirror, creating it if missing.",
)
@click.argument("url", required=False, metavar="<url>")
@click.argument("refspecs", nargs=-1, metavar="[<refspec>...]")
@click.option(
    "--depth",
    type=click.IntRange(min=1),
    metavar="<n>",
    help="The depth of a partial mirror the request makes. An existing"
    " mirror keeps its own: one deeper, or full, serves the request; one"
    " shallower fails it.",
)
@click.option(
    "--all",
    "every",
    is_flag=True,
    help="Bring every mirror up to date instead, as git-mirror.service"
    " does daily. It takes no <url>, <refspec> or --depth.",
)
@formats
@verbosity
def fetch(
    url: str | None,
    refspecs: tuple[str, ...],
    depth: int | None,
    every: bool,
    as_json: bool,
    porcelain: bool,
    nul: bool,
    quiet: bool,
    verbose: bool,
) -> None:
    """Fetch into the mirror of <url>, creating it if it is missing.

    With no <refspec>, the mirror is full: every branch and tag of
    upstream, at full history, pruned as upstream prunes them. A partial
    mirror becomes full, deepened; no mirror becomes partial.

    Each <refspec> names one ref for the mirror to hold: a tag or a branch,
    as refs/tags/<tag>, refs/heads/<branch>, or a bare name resolved as Git
    resolves one, a tag first; or a commit, by its full ID. A mirror made
    with refspecs is partial, holding only the refs asked for. A ref held
    already makes no connection: a tag or a branch moves only on --all,
    and a commit, kept under refs/git-mirror/commits/, never moves. Each ref
    missing is fetched by itself, a commit by its ID alone. One that
    upstream cannot supply is reported, fails the request, and is never
    replaced by another.

    With --all, a full mirror is fetched and pruned, and a partial one
    fetches each tag and branch that upstream has moved. A refresh is no
    request, so cleanup does not count it as use.
    """
    format = chosen(as_json, porcelain, nul)
    process.trace = verbose
    if every:
        if url or refspecs or depth:
            message = "--all takes no <url>, <refspec> or --depth"
            raise click.UsageError(message)
        report_all(fetching.fetch_all(), format, quiet)
        return
    if url is None:
        raise click.UsageError("missing <url>, or --all")
    if depth is not None and not refspecs:
        message = "--depth needs a <refspec>: a full mirror has full history"
        raise click.UsageError(message)
    try:
        report = fetching.fetch(url, refspecs, depth)
    except ValueError as error:
        raise click.BadParameter(str(error), param_hint="<refspec>") from None
    except Failure as failure:
        ident = identity(url)
        known = describe(Mirror(ident)) if ident else {}
        fail(str(failure), format, known)
    report_fetch(report, format, quiet)
    if not report.ok:
        for outcome in report.outcomes:
            if outcome.status == "missing":
                what = f"{outcome.request}: {outcome.reason}"
                warn(f"{report.mirror.ident}: {what}")
        sys.exit(1)


def ref_record(outcome: fetching.Outcome) -> dict[str, output.Value]:
    ref = outcome.ref
    return {
        "request": outcome.request,
        "ref": ref.name if ref else None,
        "kind": ref.kind if ref else None,
        "status": outcome.status,
        "object": outcome.oid,
        "reason": outcome.reason,
    }


def report_fetch(report: fetching.Report, format: Format, quiet: bool) -> None:
    mirror = describe(report.mirror)
    refs = [ref_record(outcome) for outcome in report.outcomes]
    lines = [str(report.mirror.path)] + [
        f"{o.status:<8} {o.ref.name if o.ref else o.request}"
        f"  {o.oid or o.reason or ''}".rstrip()
        for o in report.outcomes
    ]
    records: list[Record] = [
        [*keyed("identity", mirror), ("ok", report.ok)],
        *(keyed("ref", r) for r in refs),
    ]
    if format is Format.TEXT and quiet:
        return
    output.emit(
        format, {"ok": report.ok, **mirror, "refs": refs}, records, lines
    )


def report_all(
    reports: Iterable[fetching.Refresh], format: Format, quiet: bool
) -> None:
    reports = list(reports)
    ok = all(report.error is None for report in reports)
    entries = [
        {
            **describe(report.mirror),
            "moved": [ref.name for ref in report.moved],
            "error": report.error,
        }
        for report in reports
    ]
    lines = [
        f"{'failed' if r.error else 'fetched':<8} {r.mirror.ident}"
        + "".join(
            f"\n{'moved':<8} {r.mirror.ident} {ref.name}" for ref in r.moved
        )
        for r in reports
    ]
    records: list[Record] = [
        [
            ("identity", r.mirror.ident),
            ("path", str(r.mirror.path)),
            ("moved", " ".join(ref.name for ref in r.moved) or None),
            ("error", r.error),
        ]
        for r in reports
    ]
    for report in reports:
        if report.error:
            warn(report.error)
    if not (format is Format.TEXT and quiet):
        output.emit(format, {"ok": ok, "mirrors": entries}, records, lines)
    if not ok:
        sys.exit(1)


@cli.command(
    context_settings={"ignore_unknown_options": True},
    options_metavar=OPTIONS,
    short_help="Clone a repository, borrowing its mirror's objects.",
)
@click.argument("url", metavar="<url>")
@click.argument(
    "rest",
    nargs=-1,
    type=click.UNPROCESSED,
    metavar="[<dir>] [-- <git-clone-option>...]",
)
def clone(url: str, rest: tuple[str, ...]) -> None:
    """Clone <url> into <dir>, or Git's own default directory, borrowing
    the objects of its mirror: fetched into first, best effort, as a full
    mirror, then offered to git clone with --reference-if-able and
    --dissociate, which copies the objects in. The clone owns every object
    it needs and shares no file with the mirror, and its remote is <url>,
    never the mirror. Should anything about the mirror fail, the clone is
    made as git clone alone would make it. Options after <dir>, or after
    --, are git clone's own.
    """
    target = rest[0] if rest and not rest[0].startswith("-") else None
    options = rest[1:] if target is not None else rest
    sys.exit(fetching.clone(url, target, options))


@cli.command(
    "list",
    options_metavar=OPTIONS,
    short_help="List the mirrors in the cache.",
)
@formats
def list_mirrors(as_json: bool, porcelain: bool, nul: bool) -> None:
    """List the mirrors in the cache, with each one's profile and path."""
    format = chosen(as_json, porcelain, nul)
    found = [describe(mirror) for mirror in mirrors()]
    lines = [
        f"{m['identity']}  {m['profile'] or 'foreign'}  {m['path']}"
        for m in found
    ]
    records = [list(m.items()) for m in found]
    output.emit(
        format,
        {"ok": True, "root": str(ROOT), "mirrors": found},
        records,
        lines,
    )


@cli.command(
    options_metavar=OPTIONS, short_help="Show a mirror and the refs it holds."
)
@click.argument("url", metavar="<url>")
@click.argument("refspecs", nargs=-1, metavar="[<refspec>...]")
@formats
def info(
    url: str,
    refspecs: tuple[str, ...],
    as_json: bool,
    porcelain: bool,
    nul: bool,
) -> None:
    """Show the mirror of <url>, which may not exist yet: its path, its
    profile and depth, when it was made and last fetched into and cloned
    from, and each ref it holds, with the object it holds and when the ref
    was last asked for. With <refspec>s, only those refs, as the mirror
    holds them: info never reaches upstream.
    """
    format = chosen(as_json, porcelain, nul)
    ident = identity(url)
    if ident is None:
        fail(f"no mirror for {url}", format, {})
    mirror = Mirror(ident)
    try:
        held = mirror.held() if mirror.exists() else {}
    except Failure as failure:
        fail(str(failure), format, describe(mirror))
    wanted: list[Ref] = []
    for request in refspecs:
        try:
            parsed = fetching.parse(request)
        except ValueError as error:
            raise click.BadParameter(
                str(error), param_hint="<refspec>"
            ) from None
        if isinstance(parsed, Ref):
            wanted.append(parsed)
        else:
            tag, branch = (
                Ref(f"refs/tags/{parsed}"),
                Ref(f"refs/heads/{parsed}"),
            )
            wanted.append(
                branch if branch in held and tag not in held else tag
            )
    shown = wanted or sorted(held)
    uses = mirror.uses() if mirror.exists() else {}
    refs = [
        {
            "ref": ref.name,
            "kind": ref.kind,
            "object": held.get(ref),
            "used": uses.get(ref),
        }
        for ref in shown
    ]
    about = describe(mirror)
    lines = [
        f"{key}: {output.text(value)}" for key, value in about.items()
    ] + [f"{r['kind']:<7} {r['ref']}  {r['object'] or 'absent'}" for r in refs]
    records: list[Record] = [
        keyed("identity", about),
        *(keyed("ref", r) for r in refs),
    ]
    output.emit(format, {"ok": True, **about, "refs": refs}, records, lines)


@cli.command(
    options_metavar=OPTIONS,
    short_help="Remove what has gone unasked for 90 days.",
)
@click.argument("urls", nargs=-1, metavar="[<url>...]")
@click.option(
    "--dry-run/--no-dry-run",
    cls=Option,
    default=False,
    help="Print what would be removed, removing nothing and asking"
    " upstream nothing.",
)
@click.option(
    "--force/--no-force",
    cls=Option,
    default=False,
    help="Remove each mirror named, or every mirror, outright, asking"
    " neither how long it has gone unused nor upstream.",
)
@formats
@verbosity
def cleanup(
    urls: tuple[str, ...],
    dry_run: bool,
    force: bool,
    as_json: bool,
    porcelain: bool,
    nul: bool,
    quiet: bool,
    verbose: bool,
) -> None:
    """Remove from the mirrors of <url>s, or from every mirror, what has
    gone unasked for 90 days, by fetch or by clone, once upstream confirms
    that it still has it: a tag or branch listed at the object held, or
    any ref served again by its ID, which confirms a commit behind a tag
    that has moved on. A refusal, an unreachable remote or a refused key
    confirms nothing: what cannot be confirmed is kept, reported, and tried
    again on the next run. A partial mirror left with no ref goes too, and a
    full one unasked for goes once refreshed and its commits confirmed. Run
    daily by git-mirror.service.

    A request records its use under the lock cleanup takes, before it
    prints a path, so a path fetch printed stays safe to read for 90 days.
    """
    format = chosen(as_json, porcelain, nul)
    process.trace = verbose
    actions, failures = cleaning.cleanup(urls, dry_run=dry_run, force=force)
    for failure in failures:
        warn(failure)
    for action in actions:
        if action.verb == "kept":
            what = action.ref.name if action.ref else "the mirror"
            kept = f"{what} unused, but kept: {action.reason}"
            warn(f"{action.mirror.ident}: {kept}")
    ok = not failures and all(a.verb != "kept" for a in actions)
    entries = [
        {
            "identity": a.mirror.ident,
            "ref": a.ref.name if a.ref else None,
            "action": a.verb,
            "reason": a.reason,
        }
        for a in actions
    ]
    lines = [
        f"{a.verb} {a.mirror.ident}"
        + (f" {a.ref.name}" if a.ref else "")
        + (f", {a.reason}" if a.reason and a.verb == "would remove" else "")
        for a in actions
        if a.verb != "kept"
    ]
    records = [list(e.items()) for e in entries]
    if not (format is Format.TEXT and quiet):
        output.emit(
            format,
            {"ok": ok, "actions": entries, "errors": failures},
            records,
            lines,
        )
    if not ok:
        sys.exit(1)


def main() -> None:
    """The `git-mirror` command."""
    process.exit_on_signals()
    # GIT_MIRROR_TIMEOUT changes the time limit of every network command,
    # 300 seconds, as a test needs to.
    limit = os.environ.get("GIT_MIRROR_TIMEOUT")
    if limit:
        process.REMOTE_TIMEOUT = float(limit)
    try:
        cli.main(prog_name=PROG)
    except OSError as error:
        warn(str(error))
        sys.exit(1)
