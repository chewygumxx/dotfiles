# vim:set expandtab shiftwidth=4 filetype=python:
# SPDX-License-Identifier: (0BSD OR CC0-1.0)

#
#
# ~chewygumxx/dotfiles.git
# ::: :/src/dotfiles/output.py
#
#

"""The formats a tool's command that reports data offers.

Text is for a person to read, and may change. --json is for a program: one
JSON document on standard output, with a `version` that changes only when
the document does in a way a reader must know of. --porcelain prints
records of `<key> <value>` lines, apart by an empty line; with -z each
line ends with a NUL instead, and each record with another. The porcelain
formats are kept only for a caller that cannot parse JSON: every value is
an untyped string, an absent one is `-`, and without -z a newline in a
value breaks the format.
"""

import enum
import json
import sys
from collections.abc import Iterable, Mapping

# The version of every JSON document a tool prints.
JSON_VERSION = 1

type Value = str | int | bool | None
type Record = Iterable[tuple[str, Value]]


class Format(enum.Enum):
    TEXT = "text"
    JSON = "json"
    PORCELAIN = "porcelain"
    NUL = "nul"


def choose(*, json: bool, porcelain: bool, z: bool) -> Format:
    """The format the options name. Raises ValueError for --json together
    with --porcelain or -z; -z alone implies --porcelain."""
    if json and (porcelain or z):
        message = "--json cannot be used with --porcelain or -z"
        raise ValueError(message)
    if z:
        return Format.NUL
    if porcelain:
        return Format.PORCELAIN
    return Format.JSON if json else Format.TEXT


def text(value: Value) -> str:
    """A value as porcelain writes it."""
    if value is None:
        return "-"
    if isinstance(value, bool):
        return "true" if value else "false"
    return str(value)


def porcelain(records: Iterable[Record], *, nul: bool) -> str:
    """Records as porcelain lines, or, with `nul`, NUL-terminated ones."""
    end = "\0" if nul else "\n"
    return "".join(
        "".join(f"{key} {text(value)}{end}" for key, value in record) + end
        for record in records
    )


def emit(
    format: Format,
    document: Mapping[str, object],
    records: Iterable[Record],
    lines: Iterable[str],
) -> None:
    """Write a command's report in `format`: the JSON `document`, with the
    version added; the porcelain `records`; or the text `lines`."""
    match format:
        case Format.JSON:
            json.dump({"version": JSON_VERSION, **document}, sys.stdout)
            sys.stdout.write("\n")
        case Format.PORCELAIN | Format.NUL:
            sys.stdout.write(porcelain(records, nul=format is Format.NUL))
        case Format.TEXT:
            for line in lines:
                sys.stdout.write(f"{line}\n")
    sys.stdout.flush()
