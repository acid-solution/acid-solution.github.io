/**
 * What the two sync scripts share, scripts/fetch-bangumi.mjs and
 * scripts/fetch-music.mjs: fetching with retries, going easy on the services, storing
 * images, reading command-line options, and reporting.
 */
import { appendFile, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import sharp from "sharp";

// Services that see no User-Agent, or a generic one, tend to turn a request away.
const AGENT =
	"acid-solution-blog-sync/1.0 (https://github.com/acid-solution/acid-solution.github.io)";

export const sleep = (ms) =>
	new Promise((resolve) => {
		setTimeout(resolve, ms);
	});

/** The value given after `name` on the command line, or `fallback`. */
export function argument(name, fallback) {
	const index = process.argv.indexOf(name);
	return index === -1 ? fallback : process.argv[index + 1];
}

/** GET a URL. Trouble on the line gets another try; a rejected request does not. */
export async function request(
	url,
	{ tries = 3, timeout = 30_000, headers = {} } = {},
) {
	let failure;
	for (let attempt = 1; attempt <= tries; attempt++) {
		let response;
		try {
			response = await fetch(url, {
				headers: { "User-Agent": AGENT, ...headers },
				signal: AbortSignal.timeout(timeout),
			});
		} catch (error) {
			failure = error instanceof Error ? error : new Error(String(error));
		}
		if (response) {
			if (response.ok) {
				return response;
			}
			failure = new Error(`HTTP ${response.status} from ${url}`);
			if (response.status !== 429 && response.status < 500) {
				throw failure;
			}
		}
		if (attempt < tries) {
			await sleep(2000 * attempt);
		}
	}
	throw failure;
}

export const getJson = async (url, options) =>
	(await request(url, options)).json();

export const getText = async (url, options) =>
	(await request(url, options)).text();

export async function download(url, options) {
	const response = await request(url, {
		tries: 2,
		timeout: 60_000,
		...options,
	});
	return Buffer.from(await response.arrayBuffer());
}

/** Run `worker` over `items`, at most `limit` at a time. */
export async function mapLimit(items, limit, worker) {
	let next = 0;
	await Promise.all(
		Array.from({ length: Math.min(limit, items.length) }, async () => {
			while (next < items.length) {
				const index = next;
				next += 1;
				await worker(items[index], index);
			}
		}),
	);
}

/** Shrink an image to at most `width` pixels wide and store it as WebP. */
export async function storeImage(bytes, file, width) {
	const { data, info } = await sharp(bytes)
		.resize({ width, withoutEnlargement: true })
		.webp({ quality: 82 })
		.toBuffer({ resolveWithObject: true });
	await writeFile(file, data);
	return { width: info.width, height: info.height };
}

export async function sizeOf(file) {
	const { width, height } = await sharp(file).metadata();
	return { width, height };
}

/** The address a file under public/ has on the site. */
export function siteUrlOf(file) {
	return `/${path.relative("public", file).split(path.sep).join("/")}`;
}

/** Delete everything in `dir` that `isWanted` does not keep. The directory is made if missing. */
export async function removeOrphans(dir, isWanted) {
	await mkdir(dir, { recursive: true });
	for (const name of await readdir(dir)) {
		if (!isWanted(name)) {
			await rm(path.join(dir, name), { recursive: true });
		}
	}
}

/**
 * Run a sync script: `work` returns the report, which goes to the console and, when the
 * option --summary names a file, to the workflow's step summary. When `work` throws,
 * the report says so and the exit code is 1.
 */
export async function run(name, work) {
	const summary = argument("--summary", "");
	const writeSummary = async (report) => {
		if (summary) {
			await appendFile(summary, `${report}\n`);
		}
	};
	try {
		const report = await work();
		process.stdout.write(`${report}\n`);
		await writeSummary(report);
	} catch (error) {
		const report = [
			`### ${name} failed`,
			"",
			error instanceof Error ? error.message : String(error),
			"",
			"The previous data was left untouched.",
		].join("\n");
		process.stderr.write(`${report}\n`);
		await writeSummary(report);
		process.exitCode = 1;
	}
}
