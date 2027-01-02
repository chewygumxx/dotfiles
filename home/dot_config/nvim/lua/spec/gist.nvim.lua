#!/bin/false
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/lua/spec/gist.nvim.lua
--
--

---@module "lazy"
---@module "gist"

---@type LazyPluginSpec
local M = {
    "Rawnly/gist.nvim",
    lazy = true,

    ---@type Gist.Config
    opts = {},

    cmd = { "GistCreate", "GistCreateFromFile", "GistsList" },
}

return M
