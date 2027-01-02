#!/bin/false
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/tests/test_util_ruff.lua
--
--

--
-- conform.nvim and nvim-lint are not on the suite's runtimepath, so these
-- drive `util.ruff` directly: which `.config/ruff.toml` applies to a
-- buffer, where a configuration Ruff finds by itself takes precedence,
-- and, where Ruff is installed, a real run that has to honour it.
--

local ruff = require("util.ruff")
---@type mini.test
local MiniTest = require("mini.test")
local eq       = MiniTest.expect.equality

--- A buffer named `path`, left unloaded so nothing is read from disk.
---@param path string
---@return integer
local named = function(path)
    local buf = vim.api.nvim_create_buf(false, true)
    vim.api.nvim_buf_set_name(buf, path)
    return buf
end

describe("util.ruff.config", function()
    ---@type string
    local root

    before_each(function()
        root = vim.fs.normalize(vim.fn.tempname())
        vim.fn.mkdir(root .. "/.config", "p")
        vim.fn.mkdir(root .. "/src/pkg", "p")
        vim.fn.writefile({ "line-length = 79" }, root .. "/.config/ruff.toml")
    end)

    after_each(function()
        vim.fn.delete(root, "rf")
    end)

    it("finds the repository's .config/ruff.toml from below", function()
        local buf  = named(root .. "/src/pkg/x.py")
        local path = root .. "/.config/ruff.toml"
        eq(ruff.config(buf), { path = path, root = root })
        eq(ruff.args(buf), { "--config", path })
        eq(ruff.cwd(buf), root)
        vim.api.nvim_buf_delete(buf, { force = true })
    end)

    it("looks past a pyproject.toml that configures no Ruff", function()
        vim.fn.writefile(
            { "[project]", 'name = "x"' },
            root .. "/pyproject.toml"
        )
        local buf = named(root .. "/src/pkg/x.py")
        eq(ruff.cwd(buf), root)
        vim.api.nvim_buf_delete(buf, { force = true })
    end)

    it("leaves Ruff its own configuration where that is nearer", function()
        for _, own in ipairs({
            { "ruff.toml", { "line-length = 100" } },
            { ".ruff.toml", { "line-length = 100" } },
            { "pyproject.toml", { "[tool.ruff]", "line-length = 100" } },
        }) do
            local dir = root .. "/src/pkg"
            vim.fn.writefile(own[2], dir .. "/" .. own[1])
            local buf = named(dir .. "/x.py")
            eq(ruff.config(buf), nil)
            eq(ruff.args(buf), {})
            eq(ruff.cwd(buf), nil)
            vim.api.nvim_buf_delete(buf, { force = true })
            vim.fn.delete(dir .. "/" .. own[1])
        end
    end)

    it("has none outside a repository that keeps one", function()
        local elsewhere = vim.fs.normalize(vim.fn.tempname())
        vim.fn.mkdir(elsewhere, "p")
        local buf = named(elsewhere .. "/x.py")
        eq(ruff.config(buf), nil)
        vim.api.nvim_buf_delete(buf, { force = true })
        vim.fn.delete(elsewhere, "rf")
    end)

    it("has none for a buffer with no file", function()
        local buf = vim.api.nvim_create_buf(false, true)
        eq(ruff.config(buf), nil)
        vim.api.nvim_buf_delete(buf, { force = true })
    end)
end)

describe("util.ruff against a real repository", function()
    ---@type string
    local root

    before_each(function()
        if vim.fn.executable("ruff") ~= 1 then
            MiniTest.skip("ruff is not installed")
        end
        root = vim.fs.normalize(vim.fn.tempname())
        vim.fn.mkdir(root .. "/.config", "p")
        vim.fn.mkdir(root .. "/src", "p")
        vim.fn.writefile({ "line-length = 20" }, root .. "/.config/ruff.toml")
    end)

    after_each(function()
        if root then
            vim.fn.delete(root, "rf")
        end
    end)

    it("formats with the configuration handed to it", function()
        local file = root .. "/src/x.py"
        local buf  = named(file)
        local body = 'x = ["aaaaaaaa", "bbbbbbbb"]\n'
        local cmd  = { "ruff", "format", "--stdin-filename", file, "-" }
        vim.list_extend(cmd, ruff.args(buf))
        local done = vim.system(cmd, { cwd = ruff.cwd(buf), stdin = body })
            :wait()
        eq(done.code, 0)
        eq(done.stdout, 'x = [\n    "aaaaaaaa",\n    "bbbbbbbb",\n]\n')
        vim.api.nvim_buf_delete(buf, { force = true })
    end)
end)
