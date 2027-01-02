#!/bin/false
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/lua/option/init.lua
--
--

--
-- Setup sibling modules
--

local M = {}

--- Calls .setup() of each option module
---@return nil
M.setup = function()
    require("option.general").setup()
    require("option.fold").setup()
    require("option.view").setup()
end

return M
