#!/bin/false
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/types/luasnip.d.lua
--
--

--
-- Local stand-in for L3MON4D3/LuaSnip's own opts type, so
-- lua/spec/luasnip.lua still resolves once the plugin is pruned from
-- ~/.local/share/nvim/lazy (the plugin is already elided in
-- lua/plugin.lua, ie. `cond = false`). LuaSnip's `setup()` has no formal
-- top-level LuaCATS class, so this name is invented locally.
--

---@meta

---@class cgxx.spec.luasnip.Config
