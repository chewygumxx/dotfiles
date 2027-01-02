#!/bin/false
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/lua/spec/luasnip.lua
--
--

--
-- Snippet Engine
-- https://github.com/L3MON4D3/LuaSnip/blob/master/DOC.md
--

---@module "lazy"

---@type LazyPluginSpec
local M = {
    "L3MON4D3/LuaSnip",
    version = "v2.5.*",
    build   = "make install_jsregexp",

    ---@type cgxx.spec.luasnip.Config
    opts = {},
}

return M
