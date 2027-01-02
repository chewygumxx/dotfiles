#!/bin/false
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/lua/spec/markview.nvim.lua
--
--

---@module "lazy"

---@type LazyPluginSpec
local M = {
    "OXY2DEV/markview.nvim",

    -- The README advises against lazy-loading citing preview loading delay.
    -- I can wait.
    lazy = true,
    ft = "markdown",

    dependencies = { "saghen/blink.cmp" },

    ---@type markview.config
    opts = {},
}

return M
