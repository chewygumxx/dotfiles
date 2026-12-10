#!/bin/false
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: GPL-3.0-only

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
