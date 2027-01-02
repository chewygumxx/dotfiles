#!/bin/false
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/lua/util/spec.lua
--
--

---@module "lazy"

---@type LazySpecImport[]
local M = {
    { import = "spec" },
}

local elide = {
    "folke/noice.nvim",
    "folke/snacks.nvim",
    "L3M0NAD3/LuaSnip",
    "mikavilpas/yazi.nvim",
    "stevearc/oil.nvim",
    "kndndrj/nvim-dbee",
    "MunifTanjim/nvim-nio",
    "OXY2DEV/markview.nvim",
    "folke/which-key.nvim",
    "nvim-neorg/neorg",
    "rcarriga/nvim-notify",
    "nvim-telescope/telescope.nvim",
    "jakewvincent/mkdnflow.nvim",
    "MeanderingProgrammer/render-markdown.nvim",
}

---@return LazyPluginSpec[]
local elision = function()
    local elide_specs = {}
    for _, plugin in ipairs(elide) do
        table.insert(elide_specs, { cond = false, plugin })
    end
    return elide_specs
end

table.insert(M, { name = "elision", import = elision })

return M
