#!/bin/false
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/lua/util/checkout.lua
--
--

--
-- The checkout this configuration is deployed from: where what it tracks
-- but writes at run time is written, so a change shows up there as a diff
-- to commit. That is lazy.nvim's lockfile after an update and the word
-- list `zg` adds to, and the markdownlint configuration nvim-lint falls
-- back on, whose `extends` resolves against the checkout's `node_modules`.
--
-- chezmoi deploys `~/.config/nvim` as copies, which the next apply would
-- overwrite unasked, and renders `util.checkout_dir` there with the source
-- directory it deployed from. The source holds only that module's
-- template, so under the test runner, or on a machine without the
-- checkout, this is `stdpath("config")`.
--

local M = {}

--- The directory tracked run-time state is written to: the checkout this
--- configuration was deployed from, or `stdpath("config")` without one.
---@return string dir
M.dir = function()
    ---@type boolean, string?
    local ok, dir = pcall(require, "util.checkout_dir")
    if ok and type(dir) == "string" and vim.fn.isdirectory(dir) == 1 then
        return dir
    end
    return vim.fn.stdpath("config") .. ""
end

return M
