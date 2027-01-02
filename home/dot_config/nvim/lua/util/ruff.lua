#!/bin/false
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/lua/util/ruff.lua
--
--

--
-- Ruff as conform.nvim and nvim-lint should run it: with a repository's
-- `.config/ruff.toml` wherever Ruff would not find it by itself.
--
-- Ruff looks upward from a file for `ruff.toml`, `.ruff.toml`, or a
-- `pyproject.toml` with a `[tool.ruff]` table, and never in a `.config/`
-- directory, so a repository that keeps its configuration there, as the
-- dotfiles do, passes it to Ruff with `--config`, as its own hk steps do.
-- Ruff then resolves the configuration's relative paths, such as `src`,
-- against the directory it runs in, which is therefore the one holding
-- `.config/`. A file whose own Ruff configuration is nearer is left to
-- Ruff.
--

local M = {}

---@class (exact) cgxx.ruff.Config
---@field path string the `.config/ruff.toml` that applies
---@field root string the directory holding its `.config/`

--- The names of a configuration Ruff finds by itself, in its order of
--- preference; a `pyproject.toml` counts only with a `[tool.ruff]` table.
---@type string[]
M.files = { "ruff.toml", ".ruff.toml", "pyproject.toml" }

--- Whether `dir` holds a configuration Ruff finds by itself.
---@param dir string
---@return boolean
local function own(dir)
    for _, file in ipairs(M.files) do
        local path = vim.fs.joinpath(dir, file)
        if vim.uv.fs_stat(path) then
            if file ~= "pyproject.toml" then
                return true
            end
            local ok, lines = pcall(vim.fn.readfile, path)
            if ok then
                for _, line in ipairs(lines) do
                    if line:match("^%s*%[tool%.ruff[%].]") then
                        return true
                    end
                end
            end
        end
    end
    return false
end

--- The `.config/ruff.toml` that applies to `buf`: the nearest at or above
--- its directory, unless a configuration Ruff finds by itself is nearer.
--- Nil for a buffer with no file behind it, or none that applies.
--- Searched from the name, since `vim.fs.root(buf)` starts from the
--- process cwd for any buffer with a `buftype`.
---@param buf integer
---@return cgxx.ruff.Config?
M.config = function(buf)
    local name = vim.api.nvim_buf_get_name(buf)
    if name == "" then
        return nil
    end
    for dir in vim.fs.parents(vim.fs.normalize(name)) do
        if own(dir) then
            return nil
        end
        local path = vim.fs.joinpath(dir, ".config", "ruff.toml")
        if vim.uv.fs_stat(path) then
            return { path = path, root = dir }
        end
    end
    return nil
end

--- The arguments that hand Ruff `buf`'s configuration, appended after a
--- command's own: `--config <path>`, or none.
---@param buf integer
---@return string[]
M.args = function(buf)
    local config = M.config(buf)
    return config and { "--config", config.path } or {}
end

--- The directory Ruff runs in for `buf` under a `.config/ruff.toml`, or
--- nil, leaving the caller's own choice.
---@param buf integer
---@return string?
M.cwd = function(buf)
    local config = M.config(buf)
    return config and config.root or nil
end

return M
