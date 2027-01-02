#!/bin/false
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/lua/spec/schemastore.nvim.lua
--
--

--
-- JSON/YAML schema catalog, consumed by lsp/jsonls.lua and lsp/yamlls.lua.
-- Pure Lua data, no setup() call; lazy.nvim loads it on first require().
-- https://github.com/b0o/schemastore.nvim
--

---@module "lazy"

---@type LazyPluginSpec
local M = {
    "b0o/schemastore.nvim",
    lazy = true,
}

return M
