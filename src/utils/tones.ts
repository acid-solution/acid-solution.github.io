/**
 * One colour per category, so that each section of the home page, each entry of the
 * sidebar and each article's meta line can be told apart at a glance. The five colours
 * are `--tone-1` … `--tone-5` in src/styles/acid.css; this only says which one a name gets.
 *
 * Categories take theirs from their place in CATEGORY_TONES. A tag, or a category that
 * is not in the list, gets its colour from its name, so that it is the same everywhere.
 */
const CATEGORY_TONES = ["周报", "技术与学习", "力扣", "杂项", "面试相关"];
const TONE_COUNT = 5;

// FNV-1a, 32 bit
const hashOf = (text: string) => {
	let hash = 0x811c9dc5;
	for (const char of text) {
		hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 0x01000193);
	}
	return hash >>> 0;
};

/** Which of the five colours a name gets: 1 to 5. */
export function toneOf(name: string): number {
	const trimmed = name.trim();
	const index = CATEGORY_TONES.indexOf(trimmed);
	return ((index === -1 ? hashOf(trimmed) : index) % TONE_COUNT) + 1;
}

const styleOf = (tone: number) => `--tone: var(--tone-${tone});`;

/** Goes into the `style` of the element that takes the colour. Its CSS then uses var(--tone). */
export const toneStyle = (name: string): string => styleOf(toneOf(name));

/**
 * The same for a list, except that neighbours never share a colour: pills of one colour
 * next to each other read as one block. One that clashes with its predecessor takes the
 * next colour along.
 */
export function toneStyles(names: string[]): string[] {
	let previous = 0;
	return names.map((name) => {
		let tone = toneOf(name);
		if (tone === previous) {
			tone = (tone % TONE_COUNT) + 1;
		}
		previous = tone;
		return styleOf(tone);
	});
}
