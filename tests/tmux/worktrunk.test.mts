// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: (0BSD OR CC0-1.0)

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/tmux/worktrunk.test.mts
//
//

// Worktrunk under tmux: the aliases of aliases-tmux.toml and the tmux
// hooks of hooks.toml, run by `wt` on a scratch repository, against the
// test's own tmux server, with Worktrunk's configuration rendered by
// chezmoi from the source tree.

import {
    afterAll,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
} from "bun:test";
import {
    mkdirSync,
    mkdtempSync,
    rmSync,
    symlinkSync,
    writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dir, Server, sandbox, until } from "./harness.mts";

sandbox();

const source = join(import.meta.dir, "..", "..");

let repo = "";
let server: Server;
let env: Record<string, string> = {};

const run = (cwd: string, ...args: string[]) => {
    const result = Bun.spawnSync(args, { cwd, env });
    return {
        code: result.exitCode,
        out: result.stdout.toString().trim(),
        err: result.stderr.toString().trim(),
    };
};

const wt = (...args: string[]) => run(repo, "wt", "--yes", ...args);

const ok = (result: { code: number; out: string; err: string }) => {
    if (result.code !== 0) throw new Error(result.err || result.out);
    return result.out;
};

// The sessions on the server, by checkout.
const sessions = () =>
    server.lines(
        "list-sessions",
        "-F",
        "#{session_id} #{session_name} #{@h2t_class} #{@h2t_worktree}",
    );

// Worktrunk's configuration, rendered once by chezmoi from its template.
// The template reads the fragments in settings/ beside it, so a stand-in
// source holding only a link to them renders it, offline and at once:
// rendering from the whole source state would also evaluate externals,
// which ask GitHub for releases. An empty chezmoi configuration keeps the
// user's own out.
const worktrunk = join(source, "home", "dot_config", "worktrunk");
let rendered = "";
let config = "";

beforeAll(() => {
    rendered = mkdtempSync(join(tmpdir(), "tmux-worktrunk."));
    const empty = join(rendered, "chezmoi.toml");
    writeFileSync(empty, "");
    const stand = join(rendered, "source");
    mkdirSync(stand);
    symlinkSync(join(worktrunk, "settings"), join(stand, "settings"));
    const result = Bun.spawnSync(
        ["chezmoi", "--config", empty, "--source", stand, "execute-template"],
        { stdin: Bun.file(join(worktrunk, "config.toml.tmpl")) },
    );
    if (result.exitCode !== 0) throw new Error(result.stderr.toString());
    config = join(rendered, "worktrunk.toml");
    writeFileSync(config, result.stdout);
});

afterAll(() => rmSync(rendered, { recursive: true, force: true }));

beforeEach(() => {
    const home = dir("home");
    repo = dir("repo");
    server = new Server(dir("work"));
    env = {
        PATH: process.env.PATH ?? "/usr/bin:/bin",
        HOME: home,
        XDG_CONFIG_HOME: join(home, ".config"),
        XDG_CACHE_HOME: join(home, ".cache"),
        XDG_STATE_HOME: join(home, ".local", "state"),
        XDG_DATA_HOME: join(home, ".local", "share"),
        WORKTRUNK_CONFIG_PATH: config,
        TMUX: `${server.socket},0,0`,
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_AUTHOR_NAME: "test",
        GIT_AUTHOR_EMAIL: "test@example.invalid",
        GIT_COMMITTER_NAME: "test",
        GIT_COMMITTER_EMAIL: "test@example.invalid",
    };
    ok(run(repo, "git", "init", "-q", "-b", "main"));
    writeFileSync(join(repo, "README"), "x\n");
    ok(run(repo, "git", "add", "."));
    ok(run(repo, "git", "commit", "-q", "-m", "init"));
});

describe("wt tmux:wksp and tmux:open", () => {
    it("AT-TOP-01: opens the primary checkout's session, labelled, as JSON", () => {
        const opened = JSON.parse(ok(wt("tmux:wksp", "--format=json")));
        expect(opened.already_open).toBe(false);
        expect(opened.session_id).toMatch(/^\$\d+$/);
        expect(opened.window_id).toMatch(/^@\d+$/);
        expect(opened.pane_id).toMatch(/^%\d+$/);
        expect(sessions()).toContain(
            `${opened.session_id} repo repository ${repo}`,
        );
        expect(server.get(opened.pane_id, "#{pane_title} #{window_name}")).toBe(
            "root root",
        );
        expect(server.get(opened.pane_id, "#{pane_current_path}")).toBe(repo);
    });

    it("AT-TOP-02, AT-WTR-01: opening it again reuses the session", () => {
        const first = JSON.parse(ok(wt("tmux:wksp", "--format=json")));
        const count = sessions().length;
        const again = JSON.parse(ok(wt("tmux:wksp", "--format=json")));
        expect(again.already_open).toBe(true);
        expect(again.session_id).toBe(first.session_id);
        expect(sessions()).toHaveLength(count);
    });

    it("AT-WTR-02: creates a branch's checkout in the background", async () => {
        const client = await server.attach();
        const opened = JSON.parse(
            ok(wt("tmux:open", "-c", "feature", "--format=json")),
        );
        expect(client.get("#{session_name}")).toBe("main");
        expect(
            server.get(opened.session_id, "#{session_name} #{@h2t_class}"),
        ).toBe("repo/feature worktree");
        expect(server.get(opened.pane_id, "#{pane_current_path}")).toBe(
            `${repo}.wt/feature`,
        );
    });

    it("keeps a checkout's session apart from another's of the same name", () => {
        server.ok("new-session", "-d", "-s", "repo");
        const opened = JSON.parse(ok(wt("tmux:wksp", "--format=json")));
        expect(server.get(opened.session_id, "#{session_name}")).toBe("repo-2");
    });

    it("tmux:fish opens the primary checkout and every linked worktree", () => {
        ok(wt("switch", "--create", "one", "--no-cd", "--no-hooks"));
        ok(wt("switch", "--create", "two", "--no-cd", "--no-hooks"));
        ok(wt("tmux:fish"));
        const names = sessions().map((line) => line.split(" ")[1]);
        expect(names).toEqual(
            expect.arrayContaining(["repo", "repo/one", "repo/two"]),
        );
    });
});

describe("Worktrunk's hooks under tmux", () => {
    it("post-start opens a new worktree's session", async () => {
        ok(wt("switch", "--create", "hooked", "--no-cd"));
        await until(
            () => sessions().join("\n"),
            (now) => now.includes(`repo/hooked worktree ${repo}.wt/hooked`),
            5000,
        );
    });

    it("AT-WTR-03, AT-TOP-11: a live agent stops the removal, and nothing is destroyed", async () => {
        const opened = JSON.parse(
            ok(wt("tmux:open", "-c", "busy", "--format=json")),
        );
        const tree = `${repo}.wt/busy`;
        const bin = dir("bin");
        // A stand-in named as the harness is: a script, as the kernel names
        // a process by the file it executes, and a multi-call coreutils
        // refuses to run as `claude` through a link.
        writeFileSync(
            join(bin, "claude"),
            "#!/bin/sh\nwhile :; do sleep 1; done\n",
            {
                mode: 0o755,
            },
        );
        const agent = Bun.spawn([join(bin, "claude")], {
            cwd: tree,
            env,
        });
        try {
            const refused = wt("remove", "busy", "--foreground");
            expect(refused.code).not.toBe(0);
            expect(`${refused.out}\n${refused.err}`).toContain(
                "Agents still run in",
            );
            expect(run(tree, "test", "-d", tree).code).toBe(0);
            expect(agent.exitCode).toBeNull();
            expect(server.get(opened.session_id, "#{session_id}")).toBe(
                opened.session_id,
            );
        } finally {
            agent.kill();
            await agent.exited;
        }
        ok(wt("remove", "busy", "--foreground"));
        await until(
            () =>
                server.tmux(
                    "show-options",
                    "-v",
                    "-t",
                    opened.session_id,
                    "@h2t_worktree_removed",
                ).out,
            (flag) => flag === "1",
            5000,
        );
        expect(server.get(opened.pane_id, "#{pane_dead}")).toBe("0");
    });
});
