#!/bin/false
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/lua/spec/mason.nvim.lua
--
--

--
-- LSP/DAP/linter/formatter installer, for portability to machines
-- (e.g. Termux) that don't have servers available as system packages.
-- https://github.com/mason-org/mason.nvim
--

---@module "lazy"
---@module "mason"

---@type LazyPluginSpec
local M = {
    "mason-org/mason.nvim",
    lazy = false,

    ---@type MasonSettings
    opts = {},
}

return M
