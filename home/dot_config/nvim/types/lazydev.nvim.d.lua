#!/bin/false
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/types/lazydev.nvim.d.lua
--
--

--
-- Local stand-in for folke/lazydev.nvim's own opts type, so
-- lua/spec/lazydev.nvim.lua still resolves once the plugin is pruned
-- from ~/.local/share/nvim/lazy.
--

---@meta

---@class lazydev.Library.spec
---@field path   string
---@field words? string[]
---@field mods?  string[]

---@class lazydev.Config
---@field library? lazydev.Library.spec[]
