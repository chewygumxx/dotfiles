#!/usr/bin/env sh
# vim:set expandtab shiftwidth=4 filetype=sh:
# SPDX-License-Identifier: (0BSD OR CC0-1.0)

#
#
# ~chewygumxx/dotfiles.git
# ::: :/skills/coordinating-agents/scripts/compact-self.sh
#
#

# Compacts the agent's own conversation in its herdr pane, with the
# instructions in a file, once it has finished its turn. Run it detached
# from the turn that asks for it, as it waits for the turn to end:
#
#   compact-self.sh <instructions file>
#
# Needs $HERDR_PANE_ID, which names the agent; its pane, as herdr now
# reports it, is the one locked and written. Writes `/compact`, a space
# and the file's contents (after a space if they begin with `-`), then
# Enter, apart and pausing between (COORDINATING_AGENTS_COMPACT_PAUSE seconds, 3 by
# default), holding the pane's lock so no message falls in between.
#
# Under tmux, `h2t command` invokes `/compact` with the instructions as
# one paste and Enter, once the agent is ready, retrying for
# COORDINATING_AGENTS_COMPACT_WAIT (30min by default), and holds its lock
# until Claude Code's PreCompact acknowledges it (herdr-to-tmux D-12).
#
# Exit: 2 usage, 4 no agent on the pane, 5 the agent was not idle once
# the pane was locked, 1 other failure; under tmux, h2t's (D-25).

set -eu

here=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
# shellcheck source=pane-lock.sh source-path=SCRIPTDIR
. "$here/pane-lock.sh"

usage() {
    printf 'usage: %s <instructions file>, within herdr or tmux\n' "${0##*/}" >&2
    exit 2
}

[ $# -eq 1 ] && [ -r "$1" ] || usage
instructions=$(cat "$1")
[ -n "$instructions" ] || usage

where=$(host)
if [ "$where" = tmux ]; then
    self=$(h2t agent self --json 2>/dev/null | jq -er .id) ||
        die 4 "no agent in ${TMUX_PANE:-this pane}"
    exec h2t command --wait "${COORDINATING_AGENTS_COMPACT_WAIT:-30min}" \
        -- "$self" /compact "$instructions"
fi
[ -n "${HERDR_PANE_ID:-}" ] || usage
# The pane may have moved since $HERDR_PANE_ID was set; send-prompt.sh
# locks the pane herdr reports, so this does too.
own=$(own_pane) || die 4 "no pane $HERDR_PANE_ID"
pane=$(agent_pane "$own") || die 4 "no agent on $own"
pause=${COORDINATING_AGENTS_COMPACT_PAUSE:-3}
# herdr takes no `--`, so text beginning with `-` could pass for an option.
case $instructions in
-*) instructions=" $instructions" ;;
*) ;;
esac

# A finished turn reads idle in a pane someone is looking at, and done in
# one no one is: either is a turn boundary.
herdr agent wait "$pane" --until idle --until "done" >/dev/null ||
    die 1 'wait failed'
sleep "$pause"
lock_pane "$pane"
case $(agent_status "$pane") in
idle | done) ;;
*) die 5 "agent on $pane is not idle" ;;
esac

herdr pane send-text "$pane" '/compact ' >/dev/null 2>&1 ||
    die 1 "cannot write to pane $pane"
sleep "$pause"
herdr pane send-text "$pane" "$instructions" >/dev/null 2>&1 ||
    die 1 "/compact typed in pane $pane, instructions not sent: clear the input"
sleep "$pause"
herdr pane send-keys "$pane" enter >/dev/null 2>&1 ||
    die 1 "/compact and instructions typed in pane $pane, enter failed"
