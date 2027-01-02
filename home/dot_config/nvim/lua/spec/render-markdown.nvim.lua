#!/bin/false
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/lua/spec/render-markdown.nvim.lua
--
--

---@module "lazy"
---@module "render-markdown"

---@type LazyPluginSpec
local M = {
    "MeanderingProgrammer/render-markdown.nvim",

    ft = { "markdown" },

    ---@type render.md.UserConfig
    opts = {},
}

return M
