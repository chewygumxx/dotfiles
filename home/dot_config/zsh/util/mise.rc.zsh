#!/bin/false
# vim:set expandtab shiftwidth=4 filetype=zsh:
# SPDX-License-Identifier: (0BSD OR CC0-1.0)

#
#
# ~chewygumxx/dotfiles.git
# ::: :/home/dot_config/zsh/util/mise.rc.zsh
#
#

#
# Project development environment management
# https://mise.jdx.dev/
#

[[ -o interactive ]] || return
(($+commands[mise])) || return

eval "$(command mise activate zsh)"
