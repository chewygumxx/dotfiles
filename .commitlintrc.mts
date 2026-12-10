// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: GPL-3.0-only

//
//
// ~chewygumxx/dotfiles.git
// ::: :/.commitlintrc.mts
//
//

import { defineConfig } from "@chewygumxx/commitlint-config";

// The types, the limits and the commit prompt are shared; only the scopes
// are this repository's own.
const scopes = [
    {
        name: "agent",
        fullName: "Agentic",
        description: "Agent assets eg. instructions, skills, mcp",
    },
    {
        name: "btop",
        fullName: "Btop",
        description: "System Resource Monitor",
    },
    {
        name: "bun",
        fullName: "Bun",
        description: "JavaScript Runtime",
    },
    {
        name: "ccstatusline",
        fullName: "ccstatusline",
        description: "Claude Code Status Line",
    },
    {
        name: "chezmoi",
        fullName: "Chezmoi",
        description: "Dotfiles Manager",
    },
    {
        name: "chromium",
        fullName: "Ungoogled Chromium",
        description: "Web Browser",
    },
    {
        name: "claude",
        fullName: "Claude Code",
        description: "Agentic Harness (Anthropic)",
    },
    {
        name: "codex",
        fullName: "Codex",
        description: "Agentic Harness (OpenAI)",
    },
    {
        name: "firefox",
        fullName: "Mozilla Firefox",
        description: "Web Browser",
    },
    {
        name: "gh",
        fullName: "GitHub CLI",
        description: "GitHub's Command Line Interface",
    },
    { name: "git", fullName: "Git", description: "The Stupid Content Tracker" },
    { name: "gpg", fullName: "GnuPG", description: "GNU OpenPGP Tool" },
    {
        name: "herdr",
        fullName: "Herdr",
        description: "Terminal Multiplexer",
    },
    {
        name: "hypr",
        fullName: "Hyprland",
        description: "Wayland Compositor",
    },
    {
        name: "mise",
        fullName: "Mise",
        description: "Project development environment management",
    },
    {
        name: "npm",
        fullName: "npm",
        description: "Node Package Manager",
    },
    {
        name: "nushell",
        fullName: "Nushell",
        description: "Data-aware shell",
    },
    {
        name: "nvim",
        fullName: "Neovim",
        description: "Text Editor",
    },
    {
        name: "ssh",
        fullName: "OpenSSH",
        description: "Cryptographic Network Protocol",
    },
    {
        name: "systemd",
        fullName: "Systemd",
        description: "Service Manager",
    },
    {
        name: "termux",
        fullName: "Termux",
        description: "Terminal Emulator for Android",
    },
    {
        name: "waybar",
        fullName: "Waybar",
        description: "Wayland Status Bar",
    },
    {
        name: "wezterm",
        fullName: "WezTerm",
        description: "Terminal Emulator",
    },
    {
        name: "worktrunk",
        fullName: "Worktrunk",
        description: "Git Worktree Manager",
    },
    {
        name: "yay",
        fullName: "Yay",
        description: "AUR Helper and Pacman Wrapper",
    },
    { name: "yazi", fullName: "Yazi", description: "File Manager" },
    { name: "zsh", fullName: "Z Shell", description: "Shell" },
];

const config = defineConfig({ scopes });

// nvim-config's history came here with it, each commit marked with the id
// it had there; its messages follow that repository's scopes. Retire this
// once the merge is on main: no later range reaches those commits.
const imported = /^Imported-from: chewygumxx\/nvim-config@[0-9a-f]{40}$/m;
config.ignores = [
    ...(config.ignores ?? []),
    (message) => imported.test(message),
];

export default config;
