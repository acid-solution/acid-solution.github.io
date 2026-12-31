// Post-build guard. Usage: node scripts/check-build.mjs
//
// Astro 5.13 logs an error but still exits with code 0 when a Markdown file fails
// to render, and the page ends up published with an empty body. This script fails
// the build instead: every post must have a page, and every page that shows
// Markdown must contain rendered content. It looks at the build output only.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const DIST = join(ROOT, "dist");
const POSTS_SOURCE = join(ROOT, "src", "content", "posts");

const problems = [];
const warnings = [];

// True when the Markdown region of a page, between two markers, holds real
// content. HTML comments are removed first: the layout keeps commented-out
// markup inside the region, and it must not count as content.
function hasRenderedContent(html, startMarker, endMarker) {
	const start = html.indexOf(startMarker);
	const end = html.indexOf(endMarker, start);
	if (start === -1 || end === -1) {
		return false;
	}
	const body = html.slice(start, end).replace(/<!--[\s\S]*?-->/g, "");
	return /<(p|h[1-6]|pre|ul|ol|table|blockquote|img)\b/.test(body);
}

// The visible prose of a post body, without code, where Markdown is literal.
function proseOfPost(html) {
	const start = html.indexOf("markdown-content");
	if (start === -1) {
		return "";
	}
	return html
		.slice(start, html.indexOf('id="comment-section"', start))
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/<pre\b[\s\S]*?<\/pre>/g, "")
		.replace(/<code\b[\s\S]*?<\/code>/g, "")
		.replace(/<[^>]+>/g, "");
}

// 1. Every non-draft post must have a page, and no other page may exist.
const sources = readdirSync(POSTS_SOURCE, { recursive: true, encoding: "utf8" })
	.filter((file) => file.endsWith(".md") || file.endsWith(".mdx"))
	.map((file) => file.split(/[\\/]/).join("/"));
const expected = sources.filter(
	(file) =>
		!/^draft:\s*true\s*$/m.test(readFileSync(join(POSTS_SOURCE, file), "utf8")),
);

// A post's address is its file name without the extension, lower-cased by Astro,
// unless the front matter pins a `slug` (optionally followed by a comment).
const expectedRoutes = new Set(
	expected.map((file) => {
		const text = readFileSync(join(POSTS_SOURCE, file), "utf8");
		const pinned = /^slug:\s*([^\s#]+)(?:\s+#.*)?$/m.exec(text);
		return pinned ? pinned[1] : file.replace(/\.(md|mdx)$/, "").toLowerCase();
	}),
);

const pages = existsSync(join(DIST, "posts"))
	? readdirSync(join(DIST, "posts"), { withFileTypes: true })
			.filter((entry) => entry.isDirectory())
			.map((entry) => entry.name)
	: [];

for (const route of expectedRoutes) {
	if (
		!pages.includes(route) ||
		!existsSync(join(DIST, "posts", route, "index.html"))
	) {
		problems.push(`missing page: /posts/${route}/`);
	}
}
for (const page of pages) {
	if (!expectedRoutes.has(page)) {
		problems.push(
			`unexpected page (no source post, or a draft was published): /posts/${page}/`,
		);
	}
}

// 2. Every page that shows Markdown must have a rendered body.
for (const page of pages) {
	const html = readFileSync(join(DIST, "posts", page, "index.html"), "utf8");
	if (!hasRenderedContent(html, "markdown-content", 'id="comment-section"')) {
		problems.push(
			`/posts/${page}/: the post body is empty (the Markdown did not render)`,
		);
	}
}

// Emphasis that did not take effect is published as a literal `**`. That is
// minor, and a post may show the markers on purpose when it teaches Markdown,
// so this is a warning rather than a failure.
for (const page of pages) {
	const prose = proseOfPost(
		readFileSync(join(DIST, "posts", page, "index.html"), "utf8"),
	);
	const at = prose.indexOf("**");
	if (at !== -1) {
		const around = prose
			.slice(Math.max(0, at - 12), at + 16)
			.trim()
			.replaceAll("\n", " ");
		warnings.push(
			`/posts/${page}/: a paragraph still shows ** (bold that did not take effect?): …${around}…`,
		);
	}
}

// 3. The site-wide pages must exist.
for (const route of [
	"index.html",
	"plans/index.html",
	"archive/index.html",
	"rss.xml",
	"sitemap-index.xml",
]) {
	if (!existsSync(join(DIST, route))) {
		problems.push(`missing: ${route}`);
	}
}

// 4. The version marker and every rendered HTML page must identify the
// same build. Otherwise cache invalidation could repeatedly reload stale pages.
try {
	const { version } = JSON.parse(
		readFileSync(join(DIST, "version.json"), "utf8"),
	);
	if (
		typeof version !== "string" ||
		!/^[a-zA-Z0-9_-]{1,100}$/.test(version) ||
		version === "development"
	) {
		problems.push("invalid deployment version");
	} else {
		for (const file of readdirSync(DIST, {
			recursive: true,
			encoding: "utf8",
		})) {
			if (!file.endsWith(".html") || file.startsWith("pagefind/")) continue;
			const html = readFileSync(join(DIST, file), "utf8");
			if (!html.includes(`name="site-version" content="${version}"`)) {
				problems.push(`deployment version mismatch: ${file}`);
			}
		}
	}
} catch (error) {
	problems.push(`missing or invalid version.json: ${error.message}`);
}

if (problems.length > 0) {
	console.error("\n[check-build] The build output is broken:");
	for (const problem of problems) {
		console.error(`  - ${problem}`);
	}
	process.exit(1);
}

if (warnings.length > 0) {
	console.warn("\n[check-build] Warnings (the site is still published):");
	for (const warning of warnings) {
		console.warn(`  - ${warning}`);
	}
}

console.log(`[check-build] OK: ${pages.length} post pages, all with content.`);
