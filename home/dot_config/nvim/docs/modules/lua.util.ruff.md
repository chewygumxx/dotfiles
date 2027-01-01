# global lua.util.ruff








---

## methods
---

### M.config
---
```lua
function M.config(buf: integer) ->  cgxx.ruff.Config?
```





The `.config/ruff.toml` that applies to `buf`: the nearest at or above
its directory, unless a configuration Ruff finds by itself is nearer.
Nil for a buffer with no file behind it, or none that applies.
Searched from the name, since `vim.fs.root(buf)` starts from the
process cwd for any buffer with a `buftype`.








### M.args
---
```lua
function M.args(buf: integer) ->  string[]
```





The arguments that hand Ruff `buf`'s configuration, appended after a
command's own: `--config <path>`, or none.








### M.cwd
---
```lua
function M.cwd(buf: integer) ->  string?
```





The directory Ruff runs in for `buf` under a `.config/ruff.toml`, or
nil, leaving the caller's own choice.











## fields
---

### M.files
---
```lua
M.files : string[]
```



The names of a configuration Ruff finds by itself, in its order of
preference; a `pyproject.toml` counts only with a `[tool.ruff]` table.









