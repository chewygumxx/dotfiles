#!/bin/false
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/tests/test_util_checkout.lua
--
--

local checkout = require("util.checkout")
---@type mini.test
local MiniTest = require("mini.test")
local eq       = MiniTest.expect.equality

---@type string
local dir

--- Stands in for the module chezmoi renders on deployment.
---@param value any What `require("util.checkout_dir")` returns
---@return nil
local rendered = function(value)
    package.loaded["util.checkout_dir"] = value
end

describe("util.checkout.dir", function()
    before_each(function()
        dir = vim.fn.tempname()
        vim.fn.mkdir(dir, "p")
    end)

    after_each(function()
        package.loaded["util.checkout_dir"] = nil
        vim.fn.delete(dir, "rf")
    end)

    it("is the deployed-from checkout when it exists", function()
        rendered(dir)
        eq(checkout.dir(), dir)
    end)

    it("is stdpath('config') without the rendered module", function()
        eq(checkout.dir(), vim.fn.stdpath("config"))
    end)

    it("is stdpath('config') when the checkout is gone", function()
        rendered(dir .. "/gone")
        eq(checkout.dir(), vim.fn.stdpath("config"))
    end)

    it("is stdpath('config') when the module is not a path", function()
        rendered(true)
        eq(checkout.dir(), vim.fn.stdpath("config"))
    end)
end)
