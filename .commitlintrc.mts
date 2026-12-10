// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: GPL-3.0-only

//
//
// ~chewygumxx/dotfiles.git
// ::: :/.commitlintrc.mts
//
//

import { defineConfig } from "@chewygumxx/commitlint-config";
import type { UserConfig } from "cz-git";

const scopes = [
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
        name: "skill",
        fullName: "skill",
        description: "agentic-library's skills, before their move here",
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

const typeChoices = Object.entries(config.prompt?.questions?.type?.enum ?? {});
const scopeChoices = Object.entries(
    config.prompt?.questions?.scope?.enum ?? {},
);

const { settings } = config.prompt ?? {};

const prompt = {
    types: typeChoices.map(([value, { title, description }]) => ({
        value,
        name: `${title ?? value}    ${description ?? ""}`.trimEnd(),
    })),
    scopes: scopeChoices.map(([value, { title, description }]) => ({
        value,
        name: `${title ?? value}    ${description ?? ""}`.trimEnd(),
    })),
    typesSearchValue: true,
    scopesSearchValue: true,
    enableMultipleScopes: settings?.enableMultipleScopes,
    scopeEnumSeparator: settings?.scopeEnumSeparator,
    upperCaseSubject: true,
    markBreakingChangeMode: true,
    allowBreakingChanges: typeChoices.map(([value]) => value),
} satisfies NonNullable<UserConfig["prompt"]>;

export default { ...config, prompt: { ...config.prompt, ...prompt } };
