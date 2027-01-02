<!--
   -
   - ~chewygumxx/dotfiles.git
   - ::: :/README.md
   -
   -->

# Dotfiles of chewygumxx

The configuration of a Linux desktop (`chewytop`, on Hyprland) and an
Android phone under Termux (`chewytele`), managed with
[chezmoi](https://www.chezmoi.io): Zsh, Hyprland, WezTerm, Yazi, the
browsers and the rest of the home directory, with a few standalone
scripts and chezmoi externals.

## Install

`home/.chezmoi.toml.tmpl` puts chezmoi's source directory at
`~/dev/dotfiles`, so clone the repository there and initialise chezmoi
from it. Review the changes before applying them.

```sh
git clone git@github.com:chewygumxx/dotfiles.git ~/dev/dotfiles
chezmoi init --source ~/dev/dotfiles
chezmoi diff
chezmoi apply
```

The files under `root/` are applied by hand.

### Notification sounds

Herdr and h2t have sound turned off by default. To enable it, put your
own `notify.mp3`, `done.mp3` and `request.mp3` in `~/.local/share/audio/`
and set `enabled = true` under `[ui.sound]` in
[`ui.toml`](./home/dot_config/herdr/settings/ui.toml).

Earlier versions included `notify.mp3`, `done.mp3`, `request.mp3` and
`muffled.mp3`, generated with [ElevenLabs](https://elevenlabs.io/)'
sound effects, and `beep.mp3` from [SoundJay](https://www.soundjay.com/).
Neither's terms allow them to be published as files, so they are gone.

## Layout

| Path        | Holds                                                         |
| ----------- | ------------------------------------------------------------- |
| `home/`     | chezmoi's source state, as `.chezmoiroot` names it            |
| `root/`     | System files under `/etc`, kept as reference; nothing applies |
| `skills/`   | Agent skills for working in this repository                   |
| `tests/`    | Tests of the scripts, and the map of every test               |
| `docs/`     | Specifications, plans, reports and notes                      |
| `.config/`  | The development tooling: mise, hk and their configuration     |
| `.github/`  | CI, and the chezmoi checks that `mise run test` runs          |

`home/` follows chezmoi's source attributes: `dot_config` deploys to
`~/.config`, `private_dot_ssh` to `~/.ssh` with restricted permissions,
`executable_` files are made executable and `symlink_` files become
links. `.chezmoiignore` and `.chezmoiremove` gate and retire targets per
host, `.chezmoidata/` holds the data templates share, and
`.chezmoiexternals/` declares what chezmoi downloads. The top-level
directories, such as `dev/` and `doc/`, lay out the home directory
itself.

`home/dot_config/nvim/` is the Neovim configuration, which was
`chewygumxx/nvim-config` until it came back with its history. Its names
are its deployed names, so it is also a working configuration, with its
own tests, checks and [`README.md`](./home/dot_config/nvim/README.md).

`root/` mirrors `/` without chezmoi's prefixes: `root/etc/fstab` is
`/etc/fstab`. It has no `.chezmoiroot`, and no script applies it.

### Paired dot files

A few Lua configuration directories under `home/`, in `dot_config/` for
Hyprland, LuaRocks, WezTerm, yay and Yazi, hold what looks like a
duplicate pair, such as `dot_luacheckrc` and `.luacheckrc`. They are one
file:

- `dot_luacheckrc` is the real file, and the one chezmoi deploys, so the
  tools also work on the deployed configuration.
- `.luacheckrc` is a tracked symlink to it, for working in the
  repository: chezmoi ignores a source name that starts with a dot, and
  luacheck, luafmt and LuaLS look for their configuration by its real
  name.

Edit the `dot_` file, and keep both. A new Lua directory copies a
sibling's `dot_` files and links each with `ln -s dot_<name> .<name>`.
`git ls-files -s | grep ^120000` lists every tracked symlink.

Neovim's configuration has no pairs: its `.luarc.json`, `.luafmt.toml`
and the like serve only the source, so they are plain dot files that
chezmoi ignores, and selene rather than luacheck checks its Lua.

## Development

Work on a Linux checkout with its full Git history, and Zsh, luacheck
and systemd's user environment generator installed: the checks call
them. [mise](https://mise.jdx.dev) installs everything else, and its
`postinstall` hook installs the Bun packages, the Git hooks, the agent
skills and the vendored sources. The first run of Neovim's checks or
tests also needs the network, to clone the mini.test and lazy.nvim its
configuration pins.

```sh
mise trust
mise install
mise run check --all
```

`mise tasks` lists every task; most come from
[shared-config](https://github.com/chewygumxx/shared-config)'s packages.

- `mise run lint` and `mise run format` check and fix the changed files
  through hk. Add `--staged` for the index, `--all` for every file, or
  `--step <name>` for one step.
- `mise run test` runs every test. `mise tasks ls --tag covers:<path>`
  lists the tests of a path, and `mise run test:<subject>` runs them.
- `mise run commit` composes a commit message with the repository's
  scopes; the commit-msg hook checks it.
- `mise run act` runs CI locally in Docker.

`.shellcheckrc`, `.editorconfig-checker.json` and `.config/wt.toml` are
written from shared-config's files and this repository's additions in
`.config/overlay/`: change the overlay, then run `mise run format`.

CI runs shared-config's standard workflow, which checks the commit
messages and syncs the file headers and the repository's metadata, then
`mise run check --all`. [`AGENTS.md`](./AGENTS.md) holds the rules for
agents, and [`docs/`](./docs/README.md) the records behind the larger
changes.

<!-- vim:set expandtab shiftwidth=2 filetype=markdown foldlevel=3: -->
