#!/usr/bin/env lua
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/lsp/sqls.lua
--
--

---@type vim.lsp.Config
local M = {
    cmd       = { "sqls" },
    filetypes = { "sql", "mysql" },
    -- sqls reads its connections from `config.yml`, so that is the root
    root_markers = { "config.yml" },
}

return M
