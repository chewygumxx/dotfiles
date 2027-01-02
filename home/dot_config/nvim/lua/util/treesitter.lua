#!/bin/false
-- vim:set expandtab shiftwidth=4 filetype=lua:
-- SPDX-License-Identifier: (0BSD OR CC0-1.0)

--
--
-- ~chewygumxx/dotfiles.git
-- ::: :/home/dot_config/nvim/lua/util/treesitter.lua
--
--

--
-- Custom treesitter query predicates and directives
--

local M = {}

-- #header-role? @capture role
---@type string?
local cached_source
---@type string[]?
local cached_lines

---@param source    integer | string Buffer number, or raw source text
---@param row       integer          0-indexed row
---@param start_col integer          0-indexed start column
---@param end_col   integer          0-indexed end column (exclusive)
---@return string text
local function range_text(source, row, start_col, end_col)
    if type(source) == "number" then
        return vim.api.nvim_buf_get_text(source, row, start_col, row, end_col, {})[1]
            or ""
    end
    ---@cast source string
    if cached_source ~= source then
        cached_source, cached_lines = source, vim.split(source, "\n", {
                plain = true,
            })
    end
    local line = (cached_lines or {})[row + 1] or ""
    return line:sub(start_col + 1, end_col)
end

--- True if two nodes are separated by nothing but whitespace (usually
--- nothing at all: true byte adjacency), on the same line.
---@param source integer | string
---@param a      TSNode
---@param b      TSNode
---@return boolean
local function whitespace_only_gap(source, a, b)
    local _, _, a_end_row, a_end_col = a:range()
    local b_row, b_col               = b:range()
    if a_end_row ~= b_row then
        return false
    end
    return not range_text(source, a_end_row, a_end_col, b_col):match("%S")
end

--- Expands node to the widest run of same-line, whitespace-adjacent
--- siblings around it.
---@param node   TSNode
---@param source integer | string
---@return TSNode[] run  The siblings, in order
---@return integer index node's position in run
---@return string? text  The run's source text; nil if it spans lines
local function adjacent_run(node, source)
    ---@type TSNode[]
    local before = {}
    ---@type TSNode
    local first = node
    ---@type TSNode?
    local prev = first:prev_sibling()
    while prev and whitespace_only_gap(source, prev, first) do
        table.insert(before, 1, prev)
        first, prev = prev, prev:prev_sibling()
    end

    ---@type TSNode[]
    local run   = vim.list_extend(before, { node })
    local index = #run
    ---@type TSNode
    local last = node
    ---@type TSNode?
    local nxt = last:next_sibling()
    while nxt and whitespace_only_gap(source, last, nxt) do
        run[#run + 1] = nxt
        last, nxt     = nxt, nxt:next_sibling()
    end

    local first_row, first_col             = first:range()
    local _, _, last_end_row, last_end_col = last:range()
    if first_row ~= last_end_row then
        return run, index, nil
    end
    return run, index, range_text(source, first_row, first_col, last_end_col)
end

--- The roles of a repo-slug line's tokens, `~owner/name.git`, read from its
--- end, since the run may open with a comment leader such as `-`.
---@param texts string[] The run's token texts
---@return table<integer, string>? roles Token index -> role
local function repo_roles(texts)
    local n = #texts
    if texts[n] ~= "git" or texts[n - 1] ~= "." then
        return nil
    end
    local solidus = n - 2
    while solidus > 0 and texts[solidus] ~= "/" do
        solidus = solidus - 1
    end
    local owner = solidus - 1
    while owner > 0 and not vim.startswith(texts[owner], "~") do
        owner = owner - 1
    end
    if owner < 1 or solidus == n - 2 then
        return nil
    end

    ---@type table<integer, string>
    local roles = {
        [solidus] = "repo.solidus",
        [n - 1] = "repo.dot",
        [n] = "repo.ext",
    }
    for i = owner, solidus - 1 do
        roles[i] = "repo.owner"
    end
    for i = solidus + 1, n - 2 do
        roles[i] = "repo.name"
    end
    return roles
end

--- The roles of a repo-path line's tokens, `::: :/dir/sub/base.ext`: each
--- path component is the root directory, a subdirectory or the base name,
--- and the last `.` of the base name sets off its extension.
---@param texts string[] The run's token texts
---@return table<integer, string>? roles Token index -> role
local function path_roles(texts)
    local n = #texts
    ---@type integer?
    local k
    for i = 1, n - 4 do
        if texts[i] == ":" and texts[i + 1] == ":" and texts[i + 2] == ":"
            and texts[i + 3] == ":" and texts[i + 4] == "/" then
            k = i
            break
        end
    end
    if not k then
        return nil
    end

    ---@type table<integer, string>
    local roles = {
        [k] = "path.prepend",
        [k + 1] = "path.prepend",
        [k + 2] = "path.prepend",
        [k + 3] = "path.start",
        [k + 4] = "path.start",
    }

    -- The components between the separators, as { first, last } indices.
    ---@type [integer, integer][]
    local components = {}
    local start      = k + 5
    for i = k + 5, n + 1 do
        if i > n or texts[i] == "/" then
            if i > start then
                components[#components + 1] = { start, i - 1 }
            end
            if i <= n then
                roles[i] = "path.sep"
            end
            start = i + 1
        end
    end

    for c, range in ipairs(components) do
        local role = c == #components and "path.base"
            or c == 1 and "path.root_dir"
            or "path.subdir"
        for i = range[1], range[2] do
            roles[i] = role
        end
    end

    -- The extension: a word after the base name's last `.`, not its first.
    local base = components[#components]
    if base and base[2] - base[1] >= 2
        and texts[n - 1] == "." and texts[n]:match("^[%w_]+$") then
        roles[n - 1], roles[n] = "path.dot", "path.ext"
    end
    return roles
end

--- The header line shapes, each with the pattern its run's text must match
--- and the function that assigns its tokens their roles.
---@type { shape: string, pattern: string, roles: fun(texts: string[]): table<integer, string>? } []
local HEADER_LINES = {
    -- ~owner/name.git
    {
        shape = "repo",
        pattern = "%s*~[%w_-]+/[%w_-]+%.git$",
        roles = repo_roles,
    },
    -- ::: :/path/to/file
    { shape = "path", pattern = "%s*:::%s*:/[%w_/.-]+$", roles = path_roles },
}

--- The role a token plays in the header line it sits on, such as
--- `"repo.owner"` or `"path.ext"`, or nil if it is on no header line.
---@param node   TSNode
---@param source integer | string
---@return string? role
M.header_token_role = function(node, source)
    -- Every token of every comment is asked, once per pattern, and nearly
    -- none is on a header line: rule its line out before walking its run.
    local row = node:range()
    ---@type string?
    local whole
    if type(source) == "number" then
        whole = vim.api.nvim_buf_get_lines(source, row, row + 1, false)
            [1]
    else
        whole = range_text(source, row, 0, -1)
    end
    if not whole
        or not (whole:find(".git", 1, true) or whole:find(":::", 1, true)) then
        return nil
    end

    local run, index, line = adjacent_run(node, source)
    if not line then
        return nil
    end
    for _, header in ipairs(HEADER_LINES) do
        if line:match(header.pattern) then
            ---@type string[]
            local texts = {}
            for i, token in ipairs(run) do
                texts[i] = vim.treesitter.get_node_text(token, source)
            end
            local roles = header.roles(texts)
            return roles and roles[index]
        end
    end
    return nil
end

--- Treesitter query predicate: `#header-role? @capture role`
--- True if every captured node plays role on a file header line, as
--- `M.header_token_role` names it. Each pattern captures a single node,
--- whose role is read from its line: a pattern that sequenced the tokens
--- instead would make a query cursor try every ordered choice of them from
--- a comment, which is ruinous in a long one.
---@param match     table<integer, TSNode[]> Capture id -> matched nodes
---@param _         integer                  Pattern id (unused)
---@param source    integer | string
---@param predicate string[]                 `{ "header-role?", "@a", role }`
---@return boolean
M.header_role = function(match, _, source, predicate)
    ---@type TSNode[]?
    local nodes = match[predicate[2]]
    if not nodes then
        return true
    end
    for _, node in ipairs(nodes) do
        if M.header_token_role(node, source) ~= predicate[3] then
            return false
        end
    end
    return true
end

--- Config filenames the environment adds to mise's defaults, ie. the custom
--- names the cookbook says to adjust the predicate for. Each is a filename or
--- a path relative to a project directory, except `MISE_GLOBAL_CONFIG_FILE`.
---@return string[] names
local function mise_custom_names()
    ---@type string[]
    local names = vim.split(
        vim.env.MISE_OVERRIDE_CONFIG_FILENAMES or "",
        ":",
        { plain = true, trimempty = true }
    )
    table.insert(names, vim.env.MISE_DEFAULT_CONFIG_FILENAME)
    table.insert(names, vim.env.MISE_GLOBAL_CONFIG_FILE)
    return names
end

--- True if path names a mise config file: a default project, global, local,
--- environment or `conf.d` config, or a name the environment configures.
--- Shared by `#is-mise?` and anything else, such as an otter.nvim activation,
--- that the cookbook says should check a buffer name against the same rules.
---@param path string
---@return boolean
M.is_mise_path = function(path)
    path       = vim.fs.normalize(path)
    local name = vim.fs.basename(path)
    if name:match("^%.?mise%.toml$") or name:match("^%.?mise%.[^/]+%.toml$")
        or path:match("/%.?mise/config%.toml$")
        or path:match("/%.?mise/config%.[^/]+%.toml$")
        or path:match("/%.?mise/conf%.d/[^/]+%.toml$") then
        return true
    end
    for _, custom in ipairs(mise_custom_names()) do
        custom = vim.fs.normalize(custom)
        if custom ~= ""
            and (path == custom or vim.endswith(path, "/" .. custom)) then
            return true
        end
    end
    return false
end

--- Treesitter query predicate: `#is-mise?`
--- Restricts TOML script injections to mise config files; see `is_mise_path`.
---@param _match     table<integer, TSNode[]>
---@param _pattern   integer
---@param source     integer | string         Buffer number, or anonymous source text
---@param _predicate string[]
---@return boolean
M.is_mise = function(_match, _pattern, source, _predicate)
    -- A string parser has no filename; never borrow the current buffer's.
    if type(source) ~= "number" then
        return false
    end
    local path = vim.api.nvim_buf_get_name(source)
    return path ~= "" and M.is_mise_path(path)
end

--- Interpreters a shebang can name whose parser goes by another name. A name
--- absent here is taken to be its own parser's. `tsx` is the TypeScript
--- runner, whose scripts the TSX parser's JSX grammar would misread.
---@type table<string, string>
M.interpreters = {
    ["ash"]     = "bash",
    ["dash"]    = "bash",
    ["ksh"]     = "bash",
    ["mksh"]    = "bash",
    ["sh"]      = "bash",
    ["node"]    = "javascript",
    ["nodejs"]  = "javascript",
    ["bun"]     = "typescript",
    ["deno"]    = "typescript",
    ["ts-node"] = "typescript",
    ["tsx"]     = "typescript",
    ["pypy"]    = "python",
    ["uv"]      = "python",
    ["luajit"]  = "lua",
    ["gawk"]    = "awk",
    ["mawk"]    = "awk",
    ["nawk"]    = "awk",
    ["pwsh"]    = "powershell",
    ["rscript"] = "r",
}

--- Returns the parser a script's shebang names, or nil when it has none.
--- `env`'s flags and assignments are skipped, so `#!/usr/bin/env -S uv run`
--- names `uv`, and a version suffix is dropped, so `python3.12` is `python`.
---@param text string Script text, optionally still inside its TOML quotes
---@return string? lang
M.shebang_lang = function(text)
    ---@type string?
    local line = text:match("^['\"]*[\r\n]*#!([^\r\n]*)")
    if not line then
        return nil
    end
    ---@type string[]
    local words = vim.split(vim.trim(line), "%s+", { trimempty = true })
    ---@type string?
    local interpreter = words[1] and vim.fs.basename(words[1])
    if interpreter == "env" then
        interpreter = nil
        for i = 2, #words do
            if not words[i]:match("^%-") and not words[i]:match("=") then
                interpreter = vim.fs.basename(words[i])
                break
            end
        end
    end
    if not interpreter or interpreter == "" then
        return nil
    end
    ---@type string
    local name = interpreter:lower()
    ---@type string
    local bare = name:gsub("[%d.]+$", "")
    if bare == "" then
        bare = name
    end
    return M.interpreters[name] or M.interpreters[bare] or bare
end

--- Treesitter query directive: `#set-lang-from-shebang! @capture default`
--- Sets `injection.language` to the parser the captured script's shebang
--- names, or to `default` when it has none.
---@param match     table<integer, TSNode[]>
---@param _pattern  integer
---@param source    integer | string                Buffer number, or source text
---@param predicate [string, integer, string?]      `{ "set-lang-from-shebang!", id, default }`
---@param metadata  vim.treesitter.query.TSMetadata
---@return nil
M.set_lang_from_shebang = function(match, _pattern, source, predicate, metadata)
    ---@type integer
    local id = predicate[2]
    ---@type TSNode?
    local node = (match[id] or {})[1]
    if not node then
        return
    end
    ---@type string?
    local default = predicate[3]
    ---@type string
    local text                     = vim.treesitter.get_node_text(node, source)
    metadata["injection.language"] = M.shebang_lang(text) or default
end

--- Registers this module's custom treesitter query predicates and directives.
---@return nil
M.setup = function()
    vim.treesitter.query.add_predicate("header-role?", M.header_role, {
        force = true,
    })
    vim.treesitter.query.add_predicate("is-mise?", M.is_mise, {
        force = true,
    })
    vim.treesitter.query.add_directive(
        "set-lang-from-shebang!",
        M.set_lang_from_shebang,
        { force = true }
    )
end

return M
