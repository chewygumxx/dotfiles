#!/bin/false
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/lua/spec/nvim-jqx.lua
--
--

---@module "lazy"

---@type LazyPluginSpec
local M = {
    "gennaro-tedesco/nvim-jqx",

    ft = { "json", "yaml" },
}

return M
