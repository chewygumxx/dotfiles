#!/usr/bin/env sh
# vim:set expandtab shiftwidth=4 filetype=sh:
# SPDX-License-Identifier: (0BSD OR CC0-1.0)

#
#
# ~chewygumxx/dotfiles.git
# ::: :/skills/coordinating-agents/scripts/agent-name.sh
#
#

# Prints your own agent's name, else its pane's id, for the messages and
# files that go by it, wherever your pane has moved since it started.
# Under tmux, h2t's agent in your pane: its label, else its identifier.
#
# Exit: 2 outside herdr and tmux, 4 no agent on the pane.

set -eu

here=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
# shellcheck source=pane-lock.sh source-path=SCRIPTDIR
. "$here/pane-lock.sh"

where=$(host)
if [ "$where" = tmux ]; then
    name=$(h2t_own_name) || die 4 "no agent in ${TMUX_PANE:-this pane}"
    printf '%s\n' "$name"
    exit 0
fi
[ -n "${HERDR_PANE_ID:-}" ] || {
    printf 'usage: %s, within herdr or tmux\n' "${0##*/}" >&2
    exit 2
}
name=$(own_name) || die 4 "no agent on $HERDR_PANE_ID"
printf '%s\n' "$name"
