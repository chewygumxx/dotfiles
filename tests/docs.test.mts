// vim:set expandtab shiftwidth=4 filetype=typescript:
// SPDX-License-Identifier: (0BSD OR CC0-1.0)

//
//
// ~chewygumxx/dotfiles.git
// ::: :/tests/docs.test.mts
//
//

// docs/wiki/records.md: the index lists every record, and only records.

import { describe, expect, it } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const docs = join(import.meta.dir, "..", "docs");
const index = join(docs, "wiki", "records.md");

// A record is a dated file in one of these directories.
const kinds = ["deferred", "note", "plan", "report", "spec"];
const records = kinds
    .flatMap((kind) => [...new Bun.Glob(`${kind}/*.md`).scanSync(docs)])
    .sort();

// Every relative Markdown link of the index, as a path under docs/.
const linked = [...readFileSync(index, "utf8").matchAll(/\]\(([^)#]+)\)/g)]
    .map((match) => match[1] ?? "")
    .filter((target) => !/^[a-z]+:/.test(target))
    .map((target) => relative(docs, join(dirname(index), target)));

describe("the record index", () => {
    it("links every record", () => {
        const missing = records.filter((record) => !linked.includes(record));
        expect(missing).toEqual([]);
    });

    it("links only files that exist", () => {
        const dangling = linked.filter((path) => !existsSync(join(docs, path)));
        expect(dangling).toEqual([]);
    });
});
