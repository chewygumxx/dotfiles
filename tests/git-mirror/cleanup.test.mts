// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: GPL-3.0-only

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/git-mirror/cleanup.test.mts
//
//

// git mirror cleanup: what has gone unasked for 90 days goes, but only once
// upstream is confirmed to still have it, unless --force says otherwise. A
// test ages a request by writing an old time into the mirror's config.

import { describe, expect, it } from "bun:test";
import {
    chmodSync,
    existsSync,
    readdirSync,
    readFileSync,
    renameSync,
    statSync,
    writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
    commit,
    config,
    git,
    mirror,
    mirrorAsync,
    mirrorDir,
    refs,
    report,
    root,
    run,
    sandbox,
    sshLog,
    until,
    upstream,
    upstreamDir,
} from "./harness.mts";

sandbox();

const url = "https://github.com/o/r";
const id = "github.com/o/r";
const old = String(Math.floor(Date.now() / 1000) - 91 * 86400);
const recent = String(Math.floor(Date.now() / 1000) - 89 * 86400);

const age = (key: string, when = old) =>
    git(["config", key, when], mirrorDir(id));
const ageRef = (ref: string, when = old) => age(`mirror-ref.${ref}.used`, when);

const names = () => refs(mirrorDir(id)).map((line) => line.split(" ")[0]);

// The commit a revision names in a repository.
const commitOf = (rev: string, repo: string) =>
    git(["rev-parse", `${rev}^{commit}`], repo);

// Make upstream lose what no ref of its holds any longer.
const prune = () => {
    git(["reflog", "expire", "--expire=now", "--all"], upstreamDir(id));
    git(["gc", "--quiet", "--prune=now"], upstreamDir(id));
};

// A commit pushed to upstream on a branch, which upstream then loses
// whole: the branch deleted and its objects pruned.
const lostCommit = (work: string) => {
    git(["switch", "--quiet", "-c", "gone"], work);
    commit(work, "lost");
    git(["push", "--quiet", "origin", "gone"], work);
    const lost = git(["rev-parse", "HEAD"], work);
    return {
        lost,
        lose: () => {
            git(["push", "--quiet", "origin", "--delete", "gone"], work);
            prune();
            expect(
                run(["git", "-C", upstreamDir(id), "cat-file", "-e", lost])
                    .code,
            ).not.toBe(0);
        },
    };
};

describe("git mirror cleanup, partial", () => {
    it("removes a tag unasked for 90 days that upstream still has", () => {
        upstream(id);
        mirror(["fetch", "--depth", "1", url, "v1", "v2"]);
        ageRef("refs/tags/v1");
        ageRef("refs/tags/v2", recent);
        expect(mirror(["cleanup"])).toEqual({
            code: 0,
            out: "removed github.com/o/r refs/tags/v1",
            err: "",
        });
        expect(names()).toEqual(["refs/tags/v2"]);
        expect(config(mirrorDir(id), "mirror-ref.refs/tags/v1.used")).toBe(
            undefined,
        );
    });

    it("removes a tag upstream moved, while upstream still serves what it held", () => {
        const work = upstream(id);
        mirror(["fetch", "--depth", "1", url, "v2"]);
        commit(work, "three");
        git(["tag", "--force", "v2"], work);
        git(["push", "--quiet", "--force", "origin", "v2"], work);
        ageRef("refs/tags/v2");
        expect(mirror(["cleanup"]).out).toContain(
            "removed github.com/o/r refs/tags/v2",
        );
    });

    it("keeps a tag upstream has lost whole", () => {
        const work = upstream(id);
        mirror(["fetch", "--depth", "1", url, "v1"]);
        git(["push", "--quiet", "origin", "--delete", "v1"], work);
        prune();
        ageRef("refs/tags/v1");
        const result = report(["cleanup"]);
        expect(result.code).toBe(1);
        expect(result.json.actions).toEqual([
            {
                identity: id,
                ref: "refs/tags/v1",
                action: "kept",
                reason: "upstream could not confirm it",
            },
        ]);
        expect(result.err).toContain("refs/tags/v1 unused, but kept");
        expect(names()).toEqual(["refs/tags/v1"]);
    });

    it("keeps every ref when upstream cannot be reached", () => {
        upstream(id);
        mirror(["fetch", "--depth", "1", url, "v1", "feature"]);
        ageRef("refs/tags/v1");
        ageRef("refs/heads/feature");
        renameSync(upstreamDir(id), `${upstreamDir(id)}.gone`);
        const result = mirror(["cleanup"]);
        expect(result.code).toBe(1);
        expect(result.err).toContain("upstream could not confirm it");
        expect(names()).toEqual(["refs/heads/feature", "refs/tags/v1"]);
    });

    it("removes a mirror left with no ref, and its empty directories", () => {
        upstream(id);
        mirror(["fetch", "--depth", "1", url, "v1"]);
        ageRef("refs/tags/v1");
        expect(mirror(["cleanup"]).out).toBe(
            "removed github.com/o/r refs/tags/v1\nremoved github.com/o/r",
        );
        expect(existsSync(mirrorDir(id))).toBe(false);
        expect(
            existsSync(join(root, "cache", "git", "mirror", "github.com")),
        ).toBe(false);
        // The scratch repositories it asked upstream with are gone too.
        expect(readdirSync(join(root, "cache", "git", "mirror"))).toEqual([
            ".locks",
            "CACHEDIR.TAG",
        ]);
    });

    it("falls back on the mirror's own request for a ref with no record", () => {
        upstream(id);
        mirror(["fetch", "--depth", "1", url, "v1"]);
        git(
            ["config", "--unset", "mirror-ref.refs/tags/v1.used"],
            mirrorDir(id),
        );
        age("mirror.fetched", recent);
        expect(mirror(["cleanup"]).out).toBe("");
        age("mirror.fetched");
        age("mirror.created");
        expect(mirror(["cleanup"]).out).toContain("removed github.com/o/r");
    });

    it("keeps a mirror with no tag while it keeps a commit", () => {
        const work = upstream(id);
        mirror(["fetch", "--depth", "1", url, commitOf("v1", work)]);
        expect(mirror(["cleanup"])).toEqual({ code: 0, out: "", err: "" });
        expect(names()).toEqual([
            `refs/git-mirror/commits/${commitOf("v1", work)}`,
        ]);
    });

    it("keeps a commit upstream has lost, and removes the rest", () => {
        const work = upstream(id);
        const { lost, lose } = lostCommit(work);
        const a = commitOf("v1", work);
        mirror(["fetch", "--depth", "1", url, a, lost]);
        lose();
        ageRef(a);
        ageRef(lost);
        const result = mirror(["cleanup"]);
        expect(result.code).toBe(1);
        expect(result.out).toBe(`removed github.com/o/r ${a}`);
        expect(result.err).toContain(
            `${lost} unused, but kept: upstream could not confirm it`,
        );
        expect(names()).toEqual([`refs/git-mirror/commits/${lost}`]);
    });

    it("upgrades a mirror an earlier git-mirror made", () => {
        upstream(id);
        mirror(["fetch", "--depth", "1", url, "v1", "v2"]);
        const dir = mirrorDir(id);
        // The layout before this one: a `pinned` profile, and a use record
        // per tag, mirror.<tag>.used.
        for (const key of [
            "mirror.layout",
            "mirror.depth",
            "mirror.created",
            "mirror.fetched",
        ])
            git(["config", "--unset", key], dir);
        git(["config", "--remove-section", "mirror-ref.refs/tags/v1"], dir);
        git(["config", "--remove-section", "mirror-ref.refs/tags/v2"], dir);
        git(["config", "mirror.profile", "pinned"], dir);
        git(["config", "mirror.used", recent], dir);
        git(["config", "mirror.v1.used", old], dir);
        expect(mirror(["cleanup"]).out).toBe(
            "removed github.com/o/r refs/tags/v1",
        );
        expect(config(dir, "mirror.profile")).toBe("partial");
        expect(config(dir, "mirror.depth")).toBe("1");
        expect(config(dir, "mirror-ref.refs/tags/v2.used")).toBe(recent);
        expect(config(dir, "mirror.v2.used")).toBeUndefined();
    });
});

describe("git mirror cleanup, full", () => {
    it("removes a mirror unasked for 90 days once refreshed", () => {
        upstream(id);
        mirror(["fetch", url]);
        age("mirror.fetched");
        age("mirror.created");
        expect(mirror(["cleanup"])).toEqual({
            code: 0,
            out: "removed github.com/o/r",
            err: "",
        });
        expect(existsSync(mirrorDir(id))).toBe(false);
    });

    it("keeps a mirror recently cloned from, though long not fetched into", () => {
        upstream(id);
        mirror(["clone", url, join(root, "dest")]);
        age("mirror.fetched");
        age("mirror.created");
        age("mirror.cloned", recent);
        expect(mirror(["cleanup"]).out).toBe("");
        expect(existsSync(mirrorDir(id))).toBe(true);
    });

    it("keeps a mirror whose upstream cannot be reached", () => {
        upstream(id);
        mirror(["fetch", url]);
        age("mirror.fetched");
        age("mirror.created");
        renameSync(upstreamDir(id), `${upstreamDir(id)}.gone`);
        const result = mirror(["cleanup"]);
        expect(result.code).toBe(1);
        expect(result.err).toContain("the mirror unused, but kept");
        expect(existsSync(mirrorDir(id))).toBe(true);
    });

    it("removes an unused mirror whose kept commits a branch holds, asking no more", () => {
        const work = upstream(id);
        mirror(["fetch", url]);
        const head = commitOf("main", work);
        mirror(["fetch", url, head]);
        age("mirror.fetched");
        age("mirror.created");
        ageRef(head);
        const before = sshLog().length;
        expect(mirror(["cleanup"]).out).toBe("removed github.com/o/r");
        // The refresh alone confirmed it: no commit was asked for.
        expect(sshLog().length).toBe(before + 1);
    });

    it("keeps an unused mirror while upstream cannot confirm a commit it keeps", () => {
        const work = upstream(id);
        const { lost, lose } = lostCommit(work);
        mirror(["fetch", url]);
        mirror(["fetch", url, lost]);
        lose();
        age("mirror.fetched");
        age("mirror.created");
        ageRef(lost);
        const result = mirror(["cleanup"]);
        expect(result.code).toBe(1);
        expect(result.err).toContain(`${lost} unused, but kept`);
        expect(names()).toContain(`refs/git-mirror/commits/${lost}`);
    });

    it("drops an unused commit from a mirror still in use", () => {
        const work = upstream(id);
        mirror(["fetch", url]);
        const head = commitOf("main", work);
        mirror(["fetch", url, head]);
        ageRef(head);
        expect(mirror(["cleanup"]).out).toBe(`removed github.com/o/r ${head}`);
        expect(names()).toEqual([
            "refs/heads/feature",
            "refs/heads/main",
            "refs/tags/v1",
            "refs/tags/v2",
        ]);
    });
});

describe("git mirror cleanup --dry-run, --force and <url>", () => {
    it("removes nothing and asks nothing in a dry run", () => {
        upstream(id);
        upstream("github.com/o/partial");
        mirror(["fetch", url]);
        mirror(["fetch", "--depth", "1", "https://github.com/o/partial", "v1"]);
        age("mirror.fetched");
        age("mirror.created");
        git(
            ["config", "mirror-ref.refs/tags/v1.used", old],
            mirrorDir("github.com/o/partial"),
        );
        const before = sshLog().length;
        const result = mirror(["cleanup", "--dry-run"]);
        expect(result.code).toBe(0);
        expect(result.out.split("\n").sort()).toEqual([
            "would remove github.com/o/partial refs/tags/v1, once confirmed",
            "would remove github.com/o/r, once refreshed and confirmed",
        ]);
        expect(sshLog().length).toBe(before);
        expect(existsSync(mirrorDir(id))).toBe(true);
        expect(refs(mirrorDir("github.com/o/partial")).length).toBe(1);
    });

    it("removes a mirror outright with --force, asking neither age nor upstream", () => {
        upstream(id);
        mirror(["fetch", "--depth", "1", url, "v1"]);
        renameSync(upstreamDir(id), `${upstreamDir(id)}.gone`);
        expect(report(["cleanup", "--force", "--dry-run", url]).json).toEqual({
            version: 1,
            ok: true,
            actions: [
                {
                    identity: id,
                    ref: null,
                    action: "would remove",
                    reason: "forced",
                },
            ],
            errors: [],
        });
        expect(existsSync(mirrorDir(id))).toBe(true);
        expect(mirror(["cleanup", "--force", url]).out).toBe(
            "removed github.com/o/r",
        );
        expect(existsSync(mirrorDir(id))).toBe(false);
    });

    it("cleans up only the mirrors named", () => {
        upstream(id);
        upstream("github.com/o/other");
        mirror(["fetch", "--depth", "1", url, "v1"]);
        mirror(["fetch", "--depth", "1", "https://github.com/o/other", "v1"]);
        expect(mirror(["cleanup", "--force", url]).code).toBe(0);
        expect(existsSync(mirrorDir(id))).toBe(false);
        expect(existsSync(mirrorDir("github.com/o/other"))).toBe(true);
    });

    it("lets a request wait out a cleanup, and keeps what it then fetched", async () => {
        const work = upstream(id);
        const a = commitOf("v1", work);
        mirror(["fetch", "--depth", "1", url, a]);
        ageRef(a);

        // The cleanup holds the lock while upstream is slow to confirm.
        const cleaning = mirrorAsync(["cleanup"], { GM_SSH_DELAY: "1" });
        await until(() => sshLog().length === 2);
        const fetched = report(["fetch", "--depth", "1", url, a]);
        expect(await cleaning.exited).toBe(0);
        expect(await new Response(cleaning.stdout).text()).toBe(
            `removed github.com/o/r ${a}\nremoved github.com/o/r\n`,
        );
        expect(fetched.code).toBe(0);
        expect(fetched.json.refs[0]).toMatchObject({ status: "fetched" });

        // The path it reported serves the commit, and the next cleanup,
        // finding it asked for, leaves it be.
        expect(mirror(["cleanup"])).toEqual({ code: 0, out: "", err: "" });
        const reader = join(root, "reader");
        git(["init", "--quiet", reader]);
        git(
            [
                "fetch",
                "--quiet",
                "--depth",
                "1",
                `file://${fetched.json.path}`,
                a,
            ],
            reader,
        );
        expect(git(["cat-file", "-t", a], reader)).toBe("commit");
    });
});

describe("git mirror cleanup, guarding what it may remove", () => {
    it.each([
        ["damaged", () => "garbage line\n"],
        ["unreadable", () => ""],
    ])("keeps a mirror whose packed-refs is %s, reporting it", (kind) => {
        const work = upstream(id);
        const a = commitOf("v1", work);
        mirror(["fetch", "--depth", "1", url, a]);
        const dir = mirrorDir(id);
        const packed = join(dir, "packed-refs");
        writeFileSync(packed, kind === "damaged" ? "garbage line\n" : "");
        if (kind === "unreadable") chmodSync(packed, 0o000);
        ageRef(a);
        renameSync(upstreamDir(id), `${upstreamDir(id)}.gone`);
        const result = report(["cleanup"]);
        expect(result.code).toBe(1);
        expect(result.json.errors).toEqual([
            `${id}: Git could not list its refs`,
        ]);
        expect(result.json.actions).toEqual([]);
        expect(existsSync(dir)).toBe(true);
        chmodSync(packed, 0o644);
        expect(readFileSync(packed, "utf8")).toBe(
            kind === "damaged" ? "garbage line\n" : "",
        );
    });

    it("never removes a repository git-mirror did not make, --force or not", () => {
        const cache = join(root, "cache", "git", "mirror", "github.com", "o");
        const foreign = join(cache, "foreign.git");
        const checkout = join(cache, "checkout");
        git(["init", "--quiet", "--bare", foreign]);
        git(["init", "--quiet", checkout]);
        writeFileSync(join(checkout, "work"), "mine\n");
        const result = report(["cleanup", "--force"]);
        expect(result.code).toBe(1);
        expect(result.json.actions).toEqual([
            {
                identity: "github.com/o/foreign",
                ref: null,
                action: "kept",
                reason: "not a mirror git-mirror made",
            },
        ]);
        expect(existsSync(foreign)).toBe(true);
        expect(existsSync(join(checkout, ".git"))).toBe(true);
        // A checkout's .git is no mirror at all.
        expect(
            report(["list"]).json.mirrors.map(
                (m: { identity: string }) => m.identity,
            ),
        ).toEqual(["github.com/o/foreign"]);
    });

    it("makes nothing in the cache for a mirror not there", () => {
        const result = run([
            "sh",
            "-c",
            `umask 022 && exec git mirror cleanup --dry-run ${url} && exec git mirror cleanup ${url}`,
        ]);
        expect(result.code).toBe(0);
        expect(existsSync(join(root, "cache"))).toBe(false);
        upstream(id);
        run(["sh", "-c", `umask 022 && exec git mirror fetch ${url}`]);
        const cache = join(root, "cache", "git", "mirror");
        expect(statSync(cache).mode & 0o777).toBe(0o700);
    });

    it("reads an earlier git-mirror's mirror in a dry run, changing nothing", () => {
        upstream(id);
        mirror(["fetch", "--depth", "1", url, "v1"]);
        const dir = mirrorDir(id);
        for (const key of [
            "mirror.layout",
            "mirror.depth",
            "mirror.created",
            "mirror.fetched",
        ])
            git(["config", "--unset", key], dir);
        git(["config", "--remove-section", "mirror-ref.refs/tags/v1"], dir);
        git(["config", "mirror.profile", "pinned"], dir);
        git(["config", "mirror.used", recent], dir);
        git(["config", "mirror.v1.used", old], dir);
        const before = readFileSync(join(dir, "config"));
        expect(mirror(["cleanup", "--dry-run"]).out).toBe(
            "would remove github.com/o/r refs/tags/v1, once confirmed",
        );
        expect(readFileSync(join(dir, "config")).equals(before)).toBe(true);
    });
});
