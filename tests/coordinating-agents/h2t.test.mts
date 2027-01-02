// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: (0BSD OR CC0-1.0)

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/coordinating-agents/h2t.test.mts
//
//

// The scripts under tmux, against a stand-in h2t (herdr-to-tmux D-24):
// they keep their interfaces and hand delivery to h2t, which keeps its
// own lock, refusals and exit statuses.

import { describe, expect, it } from "bun:test";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
    calls,
    compact,
    root,
    run,
    sandbox,
    scripts,
    send,
} from "./harness.mts";

sandbox();

const tmux = { TMUX: "/tmp/tmux-1000/default,1,0", TMUX_PANE: "%3" };
const self = (label: string | null) =>
    writeFile(
        join(root, "h2t-self"),
        JSON.stringify({ id: "orchid-velvet-harbour-ember", label }),
    );
const h2tCalls = async () =>
    (await calls()).filter((call) => call[0] === "h2t").map((c) => c.slice(1));

describe("under tmux", () => {
    it("send-prompt.sh sends through h2t, labelled by its own agent", async () => {
        await self("alice");
        const { code } = await run(send, ["bob"], "hello\n", tmux);
        expect(code).toBe(0);
        expect(await h2tCalls()).toEqual([
            ["agent", "self", "--json"],
            [
                "send",
                "--sender",
                "alice",
                "--",
                "bob",
                "-",
                "stdin=[from alice] hello",
            ],
        ]);
        expect((await calls()).some((call) => call[0] === "herdr")).toBe(false);
    });

    it("send-prompt.sh passes h2t's refusal through", async () => {
        await writeFile(join(root, "h2t-status"), "5");
        const { code } = await run(send, ["--from", "a", "bob"], "hi", tmux);
        expect(code).toBe(5);
    });

    it("send-prompt.sh schedules through h2t, bound as asked", async () => {
        const { code } = await run(
            send,
            ["--from", "a", "--in", "90min", "--bind", "agent", "bob"],
            "later",
            tmux,
        );
        expect(code).toBe(0);
        expect(await h2tCalls()).toEqual([
            [
                "schedule",
                "--sender",
                "a",
                "--bind",
                "agent",
                "--in",
                "90min",
                "--",
                "bob",
                "-",
                "stdin=[from a, scheduled] later",
            ],
        ]);
    });

    it("send-prompt.sh refuses --bind under herdr", async () => {
        const { code } = await run(
            send,
            ["--from", "a", "--bind", "agent", "bob"],
            "hi",
        );
        expect(code).toBe(2);
    });

    it("agent-name.sh prints h2t's label, else the identifier", async () => {
        const name = join(scripts, "agent-name.sh");
        await self("carol");
        expect((await run(name, [], "", tmux)).out).toBe("carol\n");
        await self(null);
        expect((await run(name, [], "", tmux)).out).toBe(
            "orchid-velvet-harbour-ember\n",
        );
    });

    it("agent-name.sh exits 4 with no agent in the pane", async () => {
        const name = join(scripts, "agent-name.sh");
        expect((await run(name, [], "", tmux)).code).toBe(4);
    });

    it("compact-self.sh invokes /compact through h2t, waiting for its turn", async () => {
        await self("me");
        const file = join(root, "instructions");
        await writeFile(file, "-keep the plan");
        const { code } = await run(compact, [file], "", tmux);
        expect(code).toBe(0);
        expect((await h2tCalls()).at(-1)).toEqual([
            "command",
            "--wait",
            "30min",
            "--",
            "orchid-velvet-harbour-ember",
            "/compact",
            "-keep the plan",
        ]);
    });

    it("stays with herdr in a herdr pane, even with $TMUX set", async () => {
        const { code } = await run(send, ["--from", "a", "bob"], "hi", {
            ...tmux,
            HERDR_PANE_ID: "w1:p1",
        });
        expect(code).toBe(0);
        expect(await h2tCalls()).toEqual([]);
    });
});
