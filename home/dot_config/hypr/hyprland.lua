#!/usr/bin/env lua
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)
-- luacheck: globals hl

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/hypr/hyprland.lua
--
--

--
-- Monitors
--

hl.monitor({
    output   = "eDP-1",
    mode     = "1920x1200@60",
    position = "0x0",
    scale    = 1,
})

hl.monitor({ -- Fallback
    output   = "",
    mode     = "preferred",
    position = "auto",
    scale    = "auto",
})

--
-- Sourcing
--

require("variables").setup()
require("keybinds").setup()
require("window_workspace_rules").setup()
require("autostart").setup()
