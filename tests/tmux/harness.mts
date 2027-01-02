// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: (0BSD OR CC0-1.0)

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/tmux/harness.mts
//
//

// What the tmux tests share: a tmux server of their own on a socket in a
// fresh temporary root, reading the configuration from the source tree,
// and clients attached through a pseudo-terminal (`script`), so that keys
// arrive as a terminal sends them and take the path a person's do. Panes
// run /bin/sh, so nothing of the user's shell reaches them.
//
// A test file calls `sandbox()` once, at its top: Bun loads this module
// once for every file, so hooks registered on load would reach only the
// first.

import { afterEach, beforeEach } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const conf = join(
    import.meta.dir,
    "..",
    "..",
    "home",
    "dot_config",
    "tmux",
    "tmux.conf",
);

// The bytes a terminal sends for the keys the tests press. Ctrl+digit and
// Shift+Escape have no legacy encoding: tmux reads them as CSI u.
export const keys = {
    prefix: "\x13",
    enter: "\r",
    escape: "\x1b",
    ctrlSpace: "\x00",
    ctrl: (c: string) =>
        String.fromCharCode(c.toUpperCase().charCodeAt(0) - 64),
    alt: (c: string) => `\x1b${c}`,
    ctrlDigit: (d: number) => `\x1b[${48 + d};5u`,
    shiftEscape: "\x1b[27;2u",
    shiftLeft: "\x1b[1;2D",
    shiftRight: "\x1b[1;2C",
    ctrlAlt: {
        left: "\x1b[1;7D",
        right: "\x1b[1;7C",
        up: "\x1b[1;7A",
        down: "\x1b[1;7B",
    },
};

export type Result = { code: number; out: string; err: string };

let root = "";

export const sandbox = () => {
    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "tmux-test."));
    });
    afterEach(() => {
        for (const server of servers.splice(0)) server.stop();
        rmSync(root, { recursive: true, force: true });
    });
};

// A directory under the test's root, created.
export const dir = (name: string) => {
    const path = join(root, name);
    mkdirSync(path, { recursive: true });
    return path;
};

const servers: Server[] = [];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Polls until `check` holds, or fails with what it last saw.
export const until = async <T,>(
    get: () => T,
    check: (value: T) => boolean,
    ms = 2000,
): Promise<T> => {
    const end = Date.now() + ms;
    let value = get();
    while (!check(value)) {
        if (Date.now() > end) {
            throw new Error(`timed out; last saw ${JSON.stringify(value)}`);
        }
        await sleep(25);
        value = get();
    }
    return value;
};

export class Server {
    readonly socket: string;
    readonly env: Record<string, string>;
    private clients: Client[] = [];

    // Starts a server on the configuration, with session `main` in `cwd`.
    constructor(cwd: string, config = conf) {
        this.socket = join(root, `tmux-${servers.length}.sock`);
        this.env = {
            PATH: process.env.PATH ?? "/usr/bin:/bin",
            HOME: dir("home"),
            SHELL: "/bin/sh",
            TERM: "xterm-256color",
            LANG: "C.UTF-8",
            TMUX_TMPDIR: root,
        };
        servers.push(this);
        this.ok("-f", config, "new-session", "-d", "-s", "main", "-c", cwd);
    }

    tmux(...args: string[]): Result {
        const result = Bun.spawnSync(["tmux", "-S", this.socket, ...args], {
            env: this.env,
        });
        return {
            code: result.exitCode,
            out: result.stdout.toString().trimEnd(),
            err: result.stderr.toString().trimEnd(),
        };
    }

    // Runs a command that must succeed, and returns its output.
    ok(...args: string[]): string {
        const result = this.tmux(...args);
        if (result.code !== 0) {
            throw new Error(`tmux ${args.join(" ")}: ${result.err}`);
        }
        return result.out;
    }

    // Expands a format against a target.
    get(target: string, format: string): string {
        return this.ok("display-message", "-p", "-t", target, format);
    }

    lines(...args: string[]): string[] {
        const out = this.ok(...args);
        return out === "" ? [] : out.split("\n");
    }

    // The state a reload must leave as it was.
    snapshot(): string {
        return [
            this.ok("list-keys"),
            this.ok("show-options", "-g"),
            this.ok("show-options", "-gw"),
            this.ok("show-options", "-s"),
            this.ok("show-hooks", "-g"),
        ].join("\n---\n");
    }

    // Attaches a client at 120x40 to `session`, and waits until it shows.
    async attach(session = "main", cols = 120, rows = 40): Promise<Client> {
        const before = new Set(
            this.lines("list-clients", "-F", "#{client_name}"),
        );
        const proc = Bun.spawn(
            [
                "script",
                "-qfec",
                `stty cols ${cols} rows ${rows}; exec tmux -S '${this.socket}' attach -t '${session}'`,
                "/dev/null",
            ],
            {
                env: this.env,
                stdin: "pipe",
                stdout: "ignore",
                stderr: "ignore",
            },
        );
        const names = await until(
            () => this.lines("list-clients", "-F", "#{client_name}"),
            (now) => now.some((name) => !before.has(name)),
        );
        const client = new Client(
            this,
            proc,
            names.find((name) => !before.has(name)) ?? "",
        );
        this.clients.push(client);
        return client;
    }

    stop() {
        for (const client of this.clients) client.proc.kill();
        this.tmux("kill-server");
    }
}

export class Client {
    constructor(
        readonly server: Server,
        readonly proc: Bun.Subprocess<"pipe", "ignore", "ignore">,
        readonly name: string,
    ) {}

    // Types bytes as the terminal would, then gives tmux time to act.
    async type(...chunks: string[]) {
        for (const chunk of chunks) {
            this.proc.stdin.write(chunk);
            await this.proc.stdin.flush();
            await sleep(60);
        }
        await sleep(90);
    }

    // The prefix, then each key.
    async press(...chunks: string[]) {
        await this.type(keys.prefix, ...chunks);
    }

    // Expands a format as this client sees it: its session, window and
    // pane. list-clients expands each line in its client's context, which
    // display-message, run from outside, does not.
    get(format: string): string {
        const lines = this.server.lines(
            "list-clients",
            "-F",
            `#{client_name}\t${format}`,
        );
        const line = lines.find((l) => l.startsWith(`${this.name}\t`));
        if (line === undefined) throw new Error(`no client ${this.name}`);
        return line.slice(this.name.length + 1);
    }
}
