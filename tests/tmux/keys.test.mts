// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: (0BSD OR CC0-1.0)

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/tmux/keys.test.mts
//
//

// keys.conf, key by key, as typed into an attached client: herdr's keys
// as the capability matrix carries them over (AT-KEY-01's automated part;
// the terminals themselves are tested by hand).

import { describe, expect, it } from "bun:test";
import { dir, keys, Server, sandbox, until } from "./harness.mts";

sandbox();

const panes = (server: Server, target = "main:") =>
    server.lines("list-panes", "-t", target, "-F", "#{pane_id}");

describe("the prefix", () => {
    it("is C-s, and P C-s sends a C-s through to the pane", async () => {
        const server = new Server(dir("work"));
        server.ok(
            "respawn-pane",
            "-k",
            "-t",
            "main:",
            "stty -icanon -ixon -echo; exec cat -v",
        );
        const client = await server.attach();
        await client.press(keys.prefix);
        await until(
            () => server.ok("capture-pane", "-p", "-t", "main:"),
            (screen) => screen.includes("^S"),
        );
    });
});

describe("panes", () => {
    it("P \\ and P ; split side by side and stacked, in the pane's directory", async () => {
        const work = dir("work");
        const server = new Server(work);
        const client = await server.attach();
        await client.press("\\");
        await client.press(";");
        const layout = server.lines(
            "list-panes",
            "-t",
            "main:",
            "-F",
            "#{pane_left},#{pane_top} #{pane_current_path}",
        );
        expect(layout).toHaveLength(3);
        const [first, second, third] = layout.map((line) => line.split(" "));
        expect(second[0]).not.toBe(first[0]);
        expect(third[0].split(",")[1]).not.toBe("0");
        for (const pane of layout) expect(pane.endsWith(work)).toBe(true);
    });

    it("P h/j/k/l focus, P H/J/K/L swap keeping focus, P M-h/l resize", async () => {
        const server = new Server(dir("work"));
        const client = await server.attach();
        await client.press("\\");
        const [left, right] = panes(server);
        expect(client.get("#{pane_id}")).toBe(right);
        await client.press("h");
        expect(client.get("#{pane_id}")).toBe(left);
        await client.press("L");
        expect(client.get("#{pane_id}")).toBe(left);
        expect(client.get("#{pane_at_right}")).toBe("1");
        const width = Number(client.get("#{pane_width}"));
        await client.press(keys.alt("h"));
        expect(Number(client.get("#{pane_width}"))).toBe(width + 5);
    });

    it("C-Space returns to the last pane with no prefix", async () => {
        const server = new Server(dir("work"));
        const client = await server.attach();
        await client.press("\\");
        const [left, right] = panes(server);
        await client.type(keys.ctrlSpace);
        expect(client.get("#{pane_id}")).toBe(left);
        await client.type(keys.ctrlSpace);
        expect(client.get("#{pane_id}")).toBe(right);
    });

    it("P r renames the pane, P d closes it when confirmed", async () => {
        const server = new Server(dir("work"));
        const client = await server.attach();
        await client.press("\\");
        await client.press("r");
        await client.type(keys.ctrl("u"), "tests", keys.enter);
        expect(client.get("#{pane_title}")).toBe("tests");
        await client.press("d", "n");
        expect(panes(server)).toHaveLength(2);
        await client.press("d", "y");
        expect(panes(server)).toHaveLength(1);
    });
});

describe("windows", () => {
    it("P N opens, P R renames, P 1..9 and C-M-Left/Right move between them", async () => {
        const server = new Server(dir("work"));
        const client = await server.attach();
        await client.press("N");
        expect(client.get("#{window_index}")).toBe("2");
        await client.press("R");
        await client.type(keys.ctrl("u"), "second", keys.enter);
        expect(client.get("#{window_name}")).toBe("second");
        await client.press("1");
        expect(client.get("#{window_index}")).toBe("1");
        await client.type(keys.ctrlAlt.right);
        expect(client.get("#{window_index}")).toBe("2");
        await client.type(keys.ctrlAlt.left);
        expect(client.get("#{window_index}")).toBe("1");
    });

    it("P S-Left/Right move the window, keeping it focused", async () => {
        const server = new Server(dir("work"));
        const client = await server.attach();
        await client.press("N");
        const moved = client.get("#{window_id}");
        await client.press(keys.shiftLeft);
        expect(client.get("#{window_id} #{window_index}")).toBe(`${moved} 1`);
        await client.press(keys.shiftRight);
        expect(client.get("#{window_id} #{window_index}")).toBe(`${moved} 2`);
    });

    it("P D closes a window when confirmed, and only unlinks a linked one", async () => {
        const server = new Server(dir("work"));
        server.ok("new-session", "-d", "-s", "other");
        const client = await server.attach();
        await client.press("N");
        const window = client.get("#{window_id}");
        server.ok("link-window", "-s", window, "-t", "other:");
        await client.press("D");
        expect(
            server.lines("list-windows", "-a", "-F", "#{window_id}"),
        ).toContain(window);
        expect(
            server.lines("list-windows", "-t", "main", "-F", "#{window_id}"),
        ).not.toContain(window);
        await client.press("N");
        await client.press("D", "n");
        expect(server.lines("list-windows", "-t", "main")).toHaveLength(2);
        await client.press("D", "y");
        expect(server.lines("list-windows", "-t", "main")).toHaveLength(1);
    });
});

describe("sessions", () => {
    it("P C-n asks a name and opens the session in the pane's directory", async () => {
        const work = dir("work");
        const server = new Server(work);
        const client = await server.attach();
        await client.press(keys.ctrl("n"));
        await client.type("task", keys.enter);
        expect(client.get("#{session_name} #{session_path}")).toBe(
            `task ${work}`,
        );
    });

    it("P C-r renames, P C-d closes when confirmed", async () => {
        const server = new Server(dir("work"));
        server.ok("new-session", "-d", "-s", "other");
        const client = await server.attach();
        await client.press(keys.ctrl("r"));
        await client.type(keys.ctrl("u"), "renamed", keys.enter);
        expect(client.get("#{session_name}")).toBe("renamed");
        await client.press(keys.ctrl("d"), "n");
        expect(server.lines("list-sessions")).toHaveLength(2);
        await client.press(keys.ctrl("d"), "y");
        expect(server.lines("list-sessions", "-F", "#{session_name}")).toEqual([
            "other",
        ]);
    });

    it("P C-1..9 go to a session in list order, C-M-Up/Down step", async () => {
        const server = new Server(dir("work"));
        server.ok("new-session", "-d", "-s", "next");
        const client = await server.attach();
        await client.press(keys.ctrlDigit(2));
        expect(client.get("#{session_name}")).toBe("next");
        await client.press(keys.ctrlDigit(1));
        expect(client.get("#{session_name}")).toBe("main");
        await client.type(keys.ctrlAlt.down);
        expect(client.get("#{session_name}")).toBe("next");
        await client.type(keys.ctrlAlt.up);
        expect(client.get("#{session_name}")).toBe("main");
    });
});

describe("navigate mode", () => {
    it("P w stays for h/j/k/l and C-j/C-k until Escape", async () => {
        const server = new Server(dir("work"));
        server.ok("new-session", "-d", "-s", "next");
        const client = await server.attach();
        await client.press("\\");
        const [left] = panes(server);
        await client.press("w");
        expect(client.get("#{client_key_table}")).toBe("navigate");
        await client.type("h");
        expect(client.get("#{pane_id} #{client_key_table}")).toBe(
            `${left} navigate`,
        );
        await client.type(keys.ctrl("j"));
        expect(client.get("#{session_name} #{client_key_table}")).toBe(
            "next navigate",
        );
        // A lone Escape waits on the terminal's answers to tmux's queries,
        // which `script` never gives.
        await client.type(keys.escape);
        await until(
            () => client.get("#{client_key_table}"),
            (table) => table === "root",
        );
    });
});

describe("general", () => {
    it("P z zooms, P y enters copy mode and y copies", async () => {
        const server = new Server(dir("work"));
        const client = await server.attach();
        await client.press("\\");
        await client.press("z");
        expect(client.get("#{window_zoomed_flag}")).toBe("1");
        await client.press("y");
        expect(client.get("#{pane_in_mode}")).toBe("1");
        await client.type("0", "v", "$", "y");
        expect(client.get("#{pane_in_mode}")).toBe("0");
        expect(server.lines("list-buffers")).toHaveLength(1);
    });

    it("P S-Escape reloads the configuration", async () => {
        const server = new Server(dir("work"));
        const client = await server.attach();
        server.ok("set-option", "-g", "status-position", "top");
        await client.press(keys.shiftEscape);
        expect(server.ok("show-options", "-gv", "status-position")).toBe(
            "bottom",
        );
    });

    it("AT-SES-01: P q detaches, and every process lives on to reattach", async () => {
        const server = new Server(dir("work"));
        const pid = server.get("main:", "#{pane_pid}");
        const client = await server.attach();
        await client.press("q");
        await until(
            () => server.lines("list-clients"),
            (clients) => clients.length === 0,
        );
        expect(server.get("main:", "#{pane_pid} #{pane_dead}")).toBe(
            `${pid} 0`,
        );
        const again = await server.attach();
        expect(again.get("#{pane_pid}")).toBe(pid);
    });

    it("P F1 lists every key it notes", () => {
        const server = new Server(dir("work"));
        const noted = server.ok("list-keys", "-N");
        for (const note of [
            "Send C-s to the pane",
            "Split left and right",
            "Navigate",
            "Worktree: switch or create",
            "Worktree: remove",
            "Worktree: merge into its target",
        ]) {
            expect(noted).toContain(note);
        }
    });
});
