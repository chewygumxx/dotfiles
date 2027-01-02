#!/usr/bin/env bash
# vim:set expandtab shiftwidth=4 filetype=bash:
# SPDX-License-Identifier: (0BSD OR CC0-1.0)
#
#
# ~chewygumxx/dotfiles.git
# ::: :/home/net/gallery-dl/executable_run.sh
#
#

gallery-dl \
    --cofig-json gallery-dl.conf \
    --input-file-delete tweet_urls.xargs.txt
