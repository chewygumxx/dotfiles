#!/bin/false
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/lua/filetype/man.lua
--
--

--
-- Filetype-specific configuration for Manpages
--

local M = {}

---@type { [string]: number | string | boolean }
M.local_opts = {
    number         = true,
    relativenumber = false,
}

return M
