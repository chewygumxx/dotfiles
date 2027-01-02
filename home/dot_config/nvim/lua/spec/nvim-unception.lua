#!/bin/false
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/lua/spec/nvim-unception.lua
--
--

---@module "lazy"

---@type LazyPluginSpec
local M = {
    "samjwill/nvim-unception",
    lazy = false,
    init = function()
        vim.g.unception_block_while_host_edits = true
    end,
}

return M
