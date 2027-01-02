# vim:set expandtab shiftwidth=4 filetype=python:
# SPDX-License-Identifier: (0BSD OR CC0-1.0)

#
#
# ~chewygumxx/dotfiles.git
# ::: :/src/dotfiles/git_mirror/identity.py
#
#

"""A repository's identity: <host>/<path>, the same for every spelling of
its address (SSH or HTTPS, with or without `.git`, a user, a port or
capitals), on one of the four hosts provided for: github.com,
gist.github.com, gitlab.com and codeberg.org. Any other address has none,
and gets no mirror."""

import re

from dotfiles.process import output

# An address with a scheme, and the scp-like `[user@]host:path`, the two
# forms Git accepts for a remote address. Git reads an address as scp-like
# only when a colon comes before any slash, which the second mirrors.
URL_ADDRESS = re.compile(
    r"([A-Za-z][A-Za-z0-9+.-]*)://([^/]*)(/.*)?", re.DOTALL
)
SCP_ADDRESS = re.compile(r"([^/@:]+@)?([^/:]+):(.*)", re.DOTALL)

# The schemes of a hosted remote. file://, and anything else, is not one.
HOSTED_SCHEMES = frozenset(
    {"ssh", "git+ssh", "ssh+git", "https", "http", "git"}
)

# A plain path segment, once lowercased, and a gist's identifier.
SEGMENT = re.compile(r"[a-z0-9._~-]+")
GIST = re.compile(r"[0-9a-f]+")

# Lowercasing that leaves anything but ASCII as it is, for a segment to
# fail on.
ASCII_LOWER = str.maketrans(
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz"
)


def identity(url: str) -> str | None:
    """The repository identity of `url`, as <host>/<path> without `.git`,
    or None if it gets no mirror."""

    # Expand the address as Git itself would, so a `url.<base>.insteadOf`
    # shorthand such as `gh:owner/repo` resolves to the address it stands
    # for. Inside a repository this also resolves a remote's name.
    expanded = output("ls-remote", "--get-url", url)
    if expanded is None:
        return None

    # Split the address into its host and path.
    if match := URL_ADDRESS.fullmatch(expanded):
        if match[1].lower() not in HOSTED_SCHEMES:
            return None
        rest, path = match[2], match[3] or ""
        rest = rest.rpartition("@")[2]  # drop a user, and a password with it
        host = rest.partition(":")[0]  # drop a port
    elif match := SCP_ADDRESS.fullmatch(expanded):
        host, path = match[2], match[3]
    else:
        return None  # a local path

    # Drop a query and a fragment, then the slashes at either end, then a
    # single `.git`, and lowercase what is left: each of the four hosts
    # matches names case-insensitively.
    path = re.split(r"[?#]", path, maxsplit=1)[0]
    path = path.strip("/").removesuffix(".git")
    host = host.translate(ASCII_LOWER)
    path = path.translate(ASCII_LOWER)

    # Every segment must be a plain name: no empty segment, no `.` or `..`,
    # and no `-`, which GitLab uses in its web addresses (`/-/tree/...`).
    segments = path.split("/")
    for segment in segments:
        if not SEGMENT.fullmatch(segment) or segment in {".", "..", "-"}:
            return None

    # Each host has its own shape of path.
    match host:
        case "github.com" | "codeberg.org":
            if len(segments) != 2:
                return None
        case "gitlab.com":
            # A group may hold subgroups, so any depth from owner/repo down.
            if len(segments) < 2:
                return None
        case "gist.github.com":
            # A gist's web address names its owner, `<user>/<id>`; its Git
            # address does not, and the identifier alone is the gist.
            if len(segments) == 2:
                path = segments[1]
            elif len(segments) != 1:
                return None
            if not GIST.fullmatch(path):
                return None
        case _:
            return None

    return f"{host}/{path}"


def ssh_url(ident: str) -> str:
    """The SSH address a mirror fetches from. Every mirror fetches over SSH,
    whichever address it was reached by."""
    host, _, path = ident.partition("/")
    return f"git@{host}:{path}.git"
