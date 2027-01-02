#!/bin/false
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/types/mason-lspconfig.nvim.d.lua
--
--

--
-- Local stand-in for mason-org/mason-lspconfig.nvim's own opts type, so
-- lua/spec/mason-lspconfig.nvim.lua still resolves once the plugin is
-- pruned from ~/.local/share/nvim/lazy.
--

---@meta

---@class MasonLspconfigSettings
---@field ensure_installed? string[]
---@field automatic_enable? boolean
