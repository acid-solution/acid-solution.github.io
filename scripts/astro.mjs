#!/usr/bin/env node
// Thin entry point around Astro's CLI. All package scripts go through this file.
//
// Why not `astro` directly: Astro's own bin entry (`astro/astro.js`) fails to
// start on Node 22.23 with ERR_REQUIRE_CYCLE_MODULE. Node hands that `.js` entry
// to the CommonJS loader, which then tries to load the same file back as ESM
// while it is still being evaluated. Importing the CLI module from an `.mjs`
// entry sidesteps that path, so no dependency or Node version has to change.
// Mirrors the logic of astro/astro.js.

// Windows drive letters can sometimes be lowercase, which Vite cannot process.
if (process.platform === "win32") {
	const cwd = process.cwd();
	const correctedCwd = cwd.slice(0, 1).toUpperCase() + cwd.slice(1);
	if (correctedCwd !== cwd) process.chdir(correctedCwd);
}

// `astro build` reuses the content cache in node_modules/.astro. A post whose
// rendering failed once stays empty until its file changes, even after the cause
// is fixed, so builds always start from a clean slate, like they do in CI.
const isBuild = process.argv[2] === "build" && !process.argv.includes("--force");
if (isBuild) {
	process.argv.push("--force");
}

// Every deployment (including data-only rebuilds) has one version shared by
// the static HTML and the version endpoint. Set it before Astro/Vite starts.
const { randomUUID } = await import("node:crypto");
process.env.PUBLIC_SITE_VERSION ??= randomUUID();

const { cli } = await import("../node_modules/astro/dist/cli/index.js");

await cli(process.argv);
process.exit(0);
