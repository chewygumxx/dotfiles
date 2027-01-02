#!/bin/false
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/lua/spec/mason-nvim-dap.nvim.lua
--
--

--
-- Bridges mason.nvim-installed DAP adapters to nvim-dap: wires up
-- dap.adapters/dap.configurations for everything in ensure_installed via
-- its built-in handlers. Installation itself is left to
-- mason-tool-installer.nvim.
-- https://github.com/jay-babu/mason-nvim-dap.nvim
--

---@module "lazy"

---@type LazyPluginSpec
local M = {
    "jay-babu/mason-nvim-dap.nvim",
    lazy         = false,
    dependencies = {
        "mason-org/mason.nvim",
        "mfussenegger/nvim-dap",
    },
}

M.opts = {
    ensure_installed = {
        "python", -- debugpy
        "bash",   -- bash-debug-adapter
    },
    automatic_installation = false,
}

return M
