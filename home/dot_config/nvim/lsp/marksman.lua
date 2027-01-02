#!/usr/bin/env lua
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/lsp/marksman.lua
--
--

---@type vim.lsp.Config
local M = {
    cmd          = { "marksman", "server" },
    filetypes    = { "markdown", "markdown.mdx" },
    root_markers = { ".marksman.toml", ".git" },
}

return M
