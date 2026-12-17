# global lua.util.treesitter








---

## methods
---

### M.header_token_role
---
```lua
function M.header_token_role(
  node: TSNode {
    parent = function,
    next_sibling = function,
    prev_sibling = function,
    next_named_sibling = function,
    prev_named_sibling = function,
    iter_children = function,
    field = function,
    child_count = function,
    child = function,
    named_child_count = function,
    named_children = function,
    __has_ancestor = function,
    named_child = function,
    child_with_descendant = function,
    start = function,
    end_ = function,
    range = function,
    type = function,
    symbol = function,
    named = function,
    missing = function,
    extra = function,
    has_changes = function,
    has_error = function,
    sexpr = function,
    id = function,
    tree = function,
    descendant_for_range = function,
    named_descendant_for_range = function,
    equal = function,
    byte_length = function,
},
  source: (string|integer)
) -> role string?
```





The role a token plays in the header line it sits on, such as
`"repo.owner"` or `"path.ext"`, or nil if it is on no header line.








### M.header_role
---
```lua
function M.header_role(
  match: table<integer,TSNode[]>,
  _: integer,
  source: (string|integer),
  predicate: string[]
) ->  boolean
```
@param `match` - Capture id -> matched nodes

@param `_` - Pattern id (unused)

@param `predicate` - `{ "header-role?", "@a", role }`






Treesitter query predicate: `#header-role? @capture role`
True if every captured node plays role on a file header line, as
`M.header_token_role` names it. Each pattern captures a single node,
whose role is read from its line: a pattern that sequenced the tokens
instead would make a query cursor try every ordered choice of them from
a comment, which is ruinous in a long one.








### M.is_mise_path
---
```lua
function M.is_mise_path(path: string) ->  boolean
```





True if path names a mise config file: a default project, global, local,
environment or `conf.d` config, or a name the environment configures.
Shared by `#is-mise?` and anything else, such as an otter.nvim activation,
that the cookbook says should check a buffer name against the same rules.








### M.is_mise
---
```lua
function M.is_mise(
  _match: table<integer,TSNode[]>,
  _pattern: integer,
  source: (string|integer),
  _predicate: string[]
) ->  boolean
```
@param `source` - Buffer number, or anonymous source text






Treesitter query predicate: `#is-mise?`
Restricts TOML script injections to mise config files; see `is_mise_path`.








### M.shebang_lang
---
```lua
function M.shebang_lang(text: string) -> lang string?
```
@param `text` - Script text, optionally still inside its TOML quotes






Returns the parser a script's shebang names, or nil when it has none.
`env`'s flags and assignments are skipped, so `#!/usr/bin/env -S uv run`
names `uv`, and a version suffix is dropped, so `python3.12` is `python`.








### M.set_lang_from_shebang
---
```lua
function M.set_lang_from_shebang(
  match: table<integer,TSNode[]>,
  _pattern: integer,
  source: (string|integer),
  predicate: (string,integer,string?),
  metadata: vim.treesitter.query.TSMetadata {
    range = Range?,
    offset = Range4?,
    conceal = string?,
    bo.commentstring = string?,
    [integer] = vim.treesitter.query.TSMetadata?,
    [string] = (string|integer)?,
}
) ->  nil
```
@param `source` - Buffer number, or source text

@param `predicate` - `{ "set-lang-from-shebang!", id, default }`






Treesitter query directive: `#set-lang-from-shebang! @capture default`
Sets `injection.language` to the parser the captured script's shebang
names, or to `default` when it has none.








### M.setup
---
```lua
function M.setup() ->  nil
```





Registers this module's custom treesitter query predicates and directives.











## fields
---

### M.interpreters
---
```lua
M.interpreters : table<string,string>
```



Interpreters a shebang can name whose parser goes by another name. A name
absent here is taken to be its own parser's. `tsx` is the TypeScript
runner, whose scripts the TSX parser's JSX grammar would misread.









