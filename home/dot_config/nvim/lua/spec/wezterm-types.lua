#!/bin/false
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/lua/spec/wezterm-types.lua
--
--

--
-- https://github.com/DrKJeff16/wezterm-types
--

---@module "lazy"

---@type LazyPluginSpec
local M = {
    "DrKJeff16/wezterm-types",
    -- Types only, read by lazydev.nvim's `library` entry through the
    -- plugin's directory. lazydev lists it as a dependency, which is all
    -- the loading it needs; `ft = "lua"` loaded it into every Lua buffer.
    lazy    = true,
    version = false,
}

return M
