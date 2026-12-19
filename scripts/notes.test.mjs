import assert from "node:assert/strict";
import test from "node:test";
import { loadNotes } from "../src/utils/notes.ts";

test("sorts across months and keeps the last entry first for a shared hour", () => {
	const entries = loadNotes({
		"2026-12.md":
			"# 随记\n\n## 2026-12-19 19\n第一条\n\n## 2026-12-19 19\n第二条\n第二行",
		"2027-01.md": "## 2027-01-01 00\n新年\n",
	});
	assert.deepEqual(
		entries.map((entry) => entry.text),
		["新年", "第二条\n第二行", "第一条"],
	);
	assert.deepEqual(
		entries.map((entry) => entry.hour),
		["2027-01-01T00", "2026-12-19T19", "2026-12-19T19"],
	);
});

test("accepts an untouched monthly file and Windows line endings", () => {
	assert.deepEqual(loadNotes({ "2026-12.md": "# 随记\n" }), []);
	assert.equal(
		loadNotes({ "2026-12.md": "## 2026-12-01 09\r\n正文\r\n" })[0].text,
		"正文",
	);
});

test("rejects invalid days, out-of-month dates, bad hours and empty notes", () => {
	for (const heading of [
		"2026-02-29 19",
		"2026-03-03 19",
		"2026-02-01 24",
		"2026-02-01 19:15",
	]) {
		assert.throws(
			() => loadNotes({ "2026-02.md": `## ${heading}\n正文\n` }),
			/2026-02.md:1/,
		);
	}
	assert.throws(
		() => loadNotes({ "2026-02.md": "## 2026-02-01 19\n" }),
		/没有正文/,
	);
});
