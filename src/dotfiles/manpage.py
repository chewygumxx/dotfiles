# vim:set expandtab shiftwidth=4 filetype=python:
# SPDX-License-Identifier: (0BSD OR CC0-1.0)

#
#
# ~chewygumxx/dotfiles.git
# ::: :/src/dotfiles/manpage.py
#
#

"""Man pages, generated from the tools' click commands.

Git answers `git <tool> --help` itself, with `git help <tool>`, which shows
the tool's man page and never runs the tool. So each tool's page is made
from the same declarations as its `-h`, written under chezmoi's
home/dot_local/share/man/man1/, and so deployed to ~/.local/share/man,
which man searches. `python -m dotfiles.manpage` writes the pages, and
with --check fails, changing nothing, should one be out of date.
"""

import argparse
import sys
from collections.abc import Mapping
from pathlib import Path

import click

from dotfiles.git_mirror import cli as git_mirror

# Each page: the command, its name in the page, a summary for NAME, and the
# sections that follow its commands.
PAGES: Mapping[str, tuple[click.Command, str, Mapping[str, str]]] = {
    "git-mirror": (git_mirror.cli, git_mirror.SUMMARY, git_mirror.SECTIONS),
}

DIRECTORY = Path("home/dot_local/share/man/man1")


def escape(text: str) -> str:
    """Text as roff takes it: a backslash, a hyphen and a leading dot or
    apostrophe kept literal."""
    text = text.replace("\\", "\\e").replace("-", "\\-")
    return "\n".join(
        f"\\&{line}" if line.startswith((".", "'")) else line
        for line in text.split("\n")
    )


def paragraphs(text: str) -> str:
    """click's help text as roff paragraphs, each rewrapped by man."""
    blocks = [block for block in text.strip().split("\n\n") if block.strip()]
    return "\n.PP\n".join(escape(" ".join(block.split())) for block in blocks)


def usage(command: click.Command, ctx: click.Context) -> str:
    pieces = " ".join(command.collect_usage_pieces(ctx))
    return f"\\fB{escape(ctx.command_path)}\\fR {escape(pieces)}"


def options(command: click.Command, ctx: click.Context) -> list[str]:
    lines: list[str] = []
    for param in command.get_params(ctx):
        if not isinstance(param, click.Option):
            continue
        record = param.get_help_record(ctx)
        if record is None:
            continue
        name, help = record
        lines += [".TP", f"\\fB{escape(name)}\\fR", escape(help)]
    return lines


def render(
    command: click.Command,
    name: str,
    summary: str,
    sections: Mapping[str, str],
) -> str:
    """The man page of a click group, or of a lone command."""
    root = click.Context(command, info_name=command.name)
    title = name.upper()
    lines = [
        f'.TH "{escape(title)}" 1 "" "dotfiles" "Dotfiles Manual"',
        ".SH NAME",
        f"{escape(name)} \\- {escape(summary)}",
        ".SH SYNOPSIS",
        ".nf",
    ]
    commands: list[tuple[click.Command, click.Context]] = []
    if isinstance(command, click.Group):
        for sub in command.list_commands(root):
            child = command.get_command(root, sub)
            if child is not None and not child.hidden:
                ctx = click.Context(child, info_name=sub, parent=root)
                commands.append((child, ctx))
    else:
        commands.append((command, root))
    lines += [usage(child, ctx) for child, ctx in commands]
    lines += [".fi", ".SH DESCRIPTION", paragraphs(command.help or "")]
    if isinstance(command, click.Group):
        lines.append(".SH COMMANDS")
        for child, ctx in commands:
            lines += [".SS " + escape(ctx.info_name or ""), usage(child, ctx)]
            lines += [".PP", paragraphs(child.help or "")]
            lines += options(child, ctx)
        lines += [".SH OPTIONS", *options(command, root)]
    else:
        lines += [".SH OPTIONS", *options(command, root)]
    for heading, body in sections.items():
        lines += [f".SH {escape(heading)}", paragraphs(body)]
    return "\n".join(lines) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m dotfiles.manpage")
    parser.add_argument(
        "--check",
        action="store_true",
        help="fail, changing nothing, should a page be out of date",
    )
    check = parser.parse_args().check
    stale: list[Path] = []
    for name, (command, summary, sections) in PAGES.items():
        path = DIRECTORY / f"{name}.1"
        page = render(command, name, summary, sections)
        current = path.read_text(encoding="utf-8") if path.exists() else None
        if current == page:
            continue
        stale.append(path)
        if not check:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(page, encoding="utf-8")
    if check and stale:
        for path in stale:
            print(
                f"{path}: out of date: run `mise run format`", file=sys.stderr
            )
        sys.exit(1)


if __name__ == "__main__":
    main()
