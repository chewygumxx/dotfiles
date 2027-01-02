#!/usr/bin/env lua
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/lsp/remark_ls.lua
--
--

---@type vim.lsp.Config
local M = {
    cmd          = { "remark-language-server", "--stdio" },
    filetypes    = { "markdown" },
    root_markers = {
        ".remarkrc",
        ".remarkrc.json",
        ".remarkrc.js",
        ".remarkrc.cjs",
        ".remarkrc.mjs",
        ".remarkrc.yml",
        ".remarkrc.yaml",
        ".remarkignore",
    },
    settings     = {
        remark = { requireConfig = false },
    },
}

return M
