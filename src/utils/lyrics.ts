/**
 * Reading of the lyric files that scripts/fetch-music.mjs stores. They come in the LRC
 * format NetEase uses: one timestamp per line, as in `[01:23.45]text`.
 */

export type LyricLine = {
	time: number;
	text: string;
};

// [minutes:seconds], with a fraction of one to three digits after . or :
const STAMP = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

/** All lines of an LRC text, in order of time. A line that carries several timestamps counts several times. */
export function parseLyrics(text: string): LyricLine[] {
	const lines: LyricLine[] = [];
	for (const raw of text.split(/\r?\n/)) {
		const stamps = [...raw.matchAll(STAMP)];
		if (stamps.length === 0) {
			continue;
		}
		const last = stamps[stamps.length - 1];
		const body = raw.slice((last.index ?? 0) + last[0].length).trim();
		for (const [, minutes, seconds, fraction = ""] of stamps) {
			lines.push({
				time:
					Number(minutes) * 60 +
					Number(seconds) +
					Number(fraction.padEnd(3, "0")) / 1000,
				text: body,
			});
		}
	}
	return lines.sort((a, b) => a.time - b.time);
}

/**
 * The line being sung at `time`: the last one whose time has passed. Lines that share a
 * timestamp, as an original and its translation do, light up together, so what comes
 * back is the first of them. -1 before the first line.
 */
export function activeLine(lines: LyricLine[], time: number): number {
	let found = -1;
	for (const [index, line] of lines.entries()) {
		if (line.time > time + 0.05) {
			break;
		}
		found = index;
	}
	while (found > 0 && lines[found - 1].time === lines[found].time) {
		found -= 1;
	}
	return found;
}
