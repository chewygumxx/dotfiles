#!/usr/bin/env lua
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/lsp/shuck.lua
--
--

---@type vim.lsp.Config
local M = {
    cmd = { "shuck", "server" },
    -- shuck's own default filetypes also cover bash/sh, but bashls
    -- already owns those here; scope shuck to zsh, the one dialect
    -- bashls doesn't support.
    filetypes    = { "zsh" },
    root_markers = { ".shuck.toml", ".git" },
}

return M
