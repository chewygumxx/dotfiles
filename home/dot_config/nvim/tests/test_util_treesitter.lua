#!/bin/false
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/tests/test_util_treesitter.lua
--
--

--
-- The predicates only ever call `:range()`/`:prev_sibling()`/
-- `:next_sibling()` on nodes, plus the `:start()`/`:end_()` that
-- `vim.treesitter.get_node_text` needs for `M.header_role`, and accept a
-- raw source string in place of a bufnr, so a real parsed buffer isn't
-- needed: a chain of duck-typed fake nodes exercises the same code paths.
--

local treesitter = require("util.treesitter")
---@type mini.test
local MiniTest = require("mini.test")
local eq       = MiniTest.expect.equality

--- Builds a chain of fake TSNode-like tables, one per spec.
---@param specs { row: integer, start_col: integer, end_col: integer } []
---@return table[] nodes
local function fake_chain(specs)
    ---@type table[]
    local nodes = {}
    for i, s in ipairs(specs) do
        -- `start`/`end_` answer the byte offset as well, which is what
        -- `vim.treesitter.get_node_text` slices a string source by. The
        -- column doubles as the offset, since every fixture is one line.
        nodes[i] = {
            range = function()
                return s.row, s.start_col, s.row, s.end_col
            end,
            start = function()
                return s.row, s.start_col, s.start_col
            end,
            end_ = function()
                return s.row, s.end_col, s.end_col
            end,
        }
    end
    for i, node in ipairs(nodes) do
        node.prev_sibling = function()
            return nodes[i - 1]
        end
        node.next_sibling = function()
            return nodes[i + 1]
        end
    end
    return nodes
end

--- Splits a one-line source into tokens the way tree-sitter-comment does:
--- a run of word characters, optionally after a `~`, or one other
--- non-blank character.
---@param source string
---@return table[] nodes
local function tokenize(source)
    ---@type { row: integer, start_col: integer, end_col: integer } []
    local specs = {}
    local pos   = 1
    while pos <= #source do
        local s, e = source:find("^~?[%w_]+", pos)
        if not s then
            s, e = source:find("^%S", pos)
        end
        if s and e then
            specs[#specs + 1] = { row = 0, start_col = s - 1, end_col = e }
            pos               = e + 1
        else
            pos = pos + 1
        end
    end
    return fake_chain(specs)
end

--- The role of every token in a one-line source, `false` for none.
---@param source string
---@return (string | false)[] roles
local function roles_of(source)
    ---@type (string | false)[]
    local roles = {}
    for i, node in ipairs(tokenize(source)) do
        roles[i] = treesitter.header_token_role(node, source) or false
    end
    return roles
end

describe("util.treesitter.header_token_role", function()
    it("reads a repo-slug line, a hyphenated name included", function()
        eq(roles_of("- ~chewygumxx/herdr-to-tmux.git"), {
            false,
            "repo.owner",
            "repo.solidus",
            "repo.name",
            "repo.name",
            "repo.name",
            "repo.name",
            "repo.name",
            "repo.dot",
            "repo.ext",
        })
    end)

    it("reads a repo-path line", function()
        eq(roles_of("- ::: :/home/dot_config/init.lua"), {
            false,
            "path.prepend",
            "path.prepend",
            "path.prepend",
            "path.start",
            "path.start",
            "path.root_dir",
            "path.sep",
            "path.subdir",
            "path.sep",
            "path.base",
            "path.dot",
            "path.ext",
        })
    end)

    it("names a file at the root its base, not the root directory", function()
        eq(roles_of("::: :/PLAN.md"), {
            "path.prepend",
            "path.prepend",
            "path.prepend",
            "path.start",
            "path.start",
            "path.base",
            "path.dot",
            "path.ext",
        })
    end)

    it("gives a dot file no extension", function()
        eq(roles_of("::: :/.editorconfig"), {
            "path.prepend",
            "path.prepend",
            "path.prepend",
            "path.start",
            "path.start",
            "path.base",
            "path.base",
        })
    end)

    it("gives no role on a line that only mentions a header", function()
        eq(roles_of("see ~chewygumxx/dotfiles.git for more"), {
            false,
            false,
            false,
            false,
            false,
            false,
            false,
            false,
        })
        eq(roles_of("just a regular comment"), { false, false, false, false })
    end)
end)

describe("util.treesitter.header_role", function()
    local source = "~chewygumxx/dotfiles.git"
    local nodes  = tokenize(source)

    it("is true when every capture plays the role", function()
        eq(
            treesitter.header_role(
                { ["@a"] = { nodes[1] } },
                0,
                source,
                { "header-role?", "@a", "repo.owner" }
            ),
            true
        )
    end)

    it("is false when a capture plays another role", function()
        eq(
            treesitter.header_role(
                { ["@a"] = { nodes[1], nodes[3] } },
                0,
                source,
                { "header-role?", "@a", "repo.owner" }
            ),
            false
        )
    end)

    it("is true when the capture is absent from match", function()
        eq(
            treesitter.header_role(
                {},
                0,
                "irrelevant",
                { "header-role?", "@a", "repo.owner" }
            ),
            true
        )
    end)
end)

describe("util.treesitter.is_mise", function()
    ---@type integer
    local buf

    before_each(function()
        buf = vim.api.nvim_create_buf(false, true)
    end)

    after_each(function()
        vim.api.nvim_buf_delete(buf, { force = true })
    end)

    it("recognizes project, global, local and environment configs", function()
        local paths = {
            "mise.toml",
            ".mise.toml",
            "mise.local.toml",
            ".mise.local.toml",
            "mise.production.toml",
            ".mise.production.local.toml",
            "mise/config.toml",
            ".mise/config.local.toml",
            ".mise/config.production.toml",
            ".config/mise/config.toml",
            ".config/mise/mise.toml",
            ".config/mise/mise.local.toml",
            ".config/mise/conf.d/tools.toml",
            ".mise/conf.d/tasks.toml",
        }
        for _, path in ipairs(paths) do
            vim.api.nvim_buf_set_name(buf, "/project/" .. path)
            eq({ path, treesitter.is_mise({}, 0, buf, {}) }, { path, true })
        end
    end)

    it("rejects unrelated TOML files and unnamed buffers", function()
        eq(treesitter.is_mise({}, 0, buf, {}), false)
        for _, path in ipairs({
            "pyproject.toml",
            "config.toml",
            "mise.toml.bak",
            "miserable.toml",
            ".config/other/config.toml",
            ".mise/other.toml",
            "mise/conf.d/nested/tools.toml",
        }) do
            vim.api.nvim_buf_set_name(buf, "/project/" .. path)
            eq({ path, treesitter.is_mise({}, 0, buf, {}) }, { path, false })
        end
    end)

    it("does not mistake anonymous source text for a buffer number", function()
        eq(treesitter.is_mise({}, 0, "run = 'echo hello'", {}), false)
        eq(treesitter.is_mise({}, 0, "0", {}), false)
    end)
end)

describe("util.treesitter.is_mise_path", function()
    local vars = {
        "MISE_OVERRIDE_CONFIG_FILENAMES",
        "MISE_DEFAULT_CONFIG_FILENAME",
        "MISE_GLOBAL_CONFIG_FILE",
    }
    ---@type table<string, string?>
    local saved = {}
    ---@type table<string, string?>
    local env = vim.env

    before_each(function()
        for _, var in ipairs(vars) do
            saved[var], env[var] = env[var], nil
        end
    end)

    after_each(function()
        for _, var in ipairs(vars) do
            env[var] = saved[var]
        end
    end)

    it("rejects custom names the environment does not configure", function()
        eq(treesitter.is_mise_path("/project/tasks.toml"), false)
        eq(treesitter.is_mise_path("/project/.config/tools.toml"), false)
        eq(treesitter.is_mise_path("/dotfiles/global.toml"), false)
    end)

    it("accepts the custom names mise reads from the environment", function()
        vim.env.MISE_OVERRIDE_CONFIG_FILENAMES = "tasks.toml:.config/tools.toml"
        vim.env.MISE_DEFAULT_CONFIG_FILENAME   = "project.toml"
        vim.env.MISE_GLOBAL_CONFIG_FILE        = "/dotfiles/global.toml"
        for _, path in ipairs({
            "/project/tasks.toml",
            "/project/.config/tools.toml",
            "/project/project.toml",
            "/dotfiles/global.toml",
        }) do
            eq({ path, treesitter.is_mise_path(path) }, { path, true })
        end
        for _, path in ipairs({
            "/project/mytasks.toml",
            "/project/tools.toml",
            "/elsewhere/global.toml",
        }) do
            eq({ path, treesitter.is_mise_path(path) }, { path, false })
        end
    end)
end)

describe("util.treesitter.shebang_lang", function()
    it("names the parser a shebang's interpreter maps to", function()
        ---@type table<string, string>
        local cases = {
            ['"""#!/usr/bin/env python3\nprint(1)\n"""'] = "python",
            ["'''\n#!/usr/bin/env -S uv run --script\n'''"] = "python",
            ['"""#!/usr/bin/env -S deno run -A\n"""'] = "typescript",
            ['"""#!/usr/bin/env FOO=1 node\n"""'] = "javascript",
            ['"""#!/usr/bin/env ts-node\n"""'] = "typescript",
            ['"""#!/usr/bin/env tsx\n"""'] = "typescript",
            ['"""#!/bin/bash -eu\n"""'] = "bash",
            ['"""#!/bin/sh\n"""'] = "bash",
            ['"""#!/usr/bin/python3.12\n"""'] = "python",
            ['"""#!/usr/bin/env lua5.1\n"""'] = "lua",
            ['"""#!/usr/bin/env fish\n"""'] = "fish",
            ['"""#!/usr/bin/env Rscript\n"""'] = "r",
            ["#!/usr/bin/env ruby\r\nputs 1"] = "ruby",
        }
        for text, lang in pairs(cases) do
            eq({ text, treesitter.shebang_lang(text) }, { text, lang })
        end
    end)

    it("returns nil when there is no usable shebang", function()
        for _, text in ipairs({
            '"""echo hi\n"""',
            '"""echo hi\n#!/bin/bash\n"""',
            '"""  #!/bin/bash\n"""',
            '"""#!\n"""',
            '"""#!/usr/bin/env -S\n"""',
        }) do
            eq({ text, treesitter.shebang_lang(text) }, { text, nil })
        end
    end)
end)

describe("util.treesitter.set_lang_from_shebang", function()
    it(
        "sets injection.language from a real capture, else the default",
        function()
            -- Lua's parser is bundled, so the directive can be driven through a
            -- real tree without TOML's. Calling the handler directly keeps the
            -- directive out of the session's registry, which test_queries.lua
            -- snapshots.
            ---@type string
            local src    = "local a = [[#!/usr/bin/env -S deno run]]\n"
                .. "local b = [[echo hi]]\n"
            local parser = vim.treesitter.get_string_parser(src, "lua")
            local root   = parser:parse()
                [1]
                :root()
            local query  = vim.treesitter.query.parse(
                "lua",
                "(string_content) @script"
            )

            ---@type (string | nil)[]
            local langs = {}
            for pattern, match in query:iter_matches(root, src) do
                ---@type vim.treesitter.query.TSMetadata
                local metadata = {}
                treesitter.set_lang_from_shebang(
                    match,
                    pattern,
                    src,
                    { "set-lang-from-shebang!", 1, "bash" },
                    metadata
                )
                table.insert(langs, metadata["injection.language"])
            end
            eq(langs, { "typescript", "bash" })
        end
    )
end)
