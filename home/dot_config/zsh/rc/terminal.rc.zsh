#!/bin/false
# vim:set expandtab shiftwidth=4 filetype=zsh:
# SPDX-License-Identifier: (0BSD OR CC0-1.0)
#
#
# ~chewygumxx/dotfiles.git
# ::: :/home/dot_config/zsh/rc/terminal.rc.zsh
#
#
[[ -o interactive ]] || return

# C-s reaches the shell and its programs rather than stopping the terminal's
# output (XOFF), as tmux's prefix is C-s and `P C-s` sends one through. C-q,
# its pair, is freed with it.
[[ -t 0 ]] && stty -ixon
