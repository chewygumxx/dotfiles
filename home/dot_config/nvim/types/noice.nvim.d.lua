#!/bin/false
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/types/noice.nvim.d.lua
--
--

--
-- Local stand-in for folke/noice.nvim's own opts type, so
-- lua/spec/noice.nvim.lua still resolves once the plugin is pruned from
-- ~/.local/share/nvim/lazy.
--

---@meta

---@class NoiceConfig
---@field lsp?     table
---@field presets? table<string, boolean>
