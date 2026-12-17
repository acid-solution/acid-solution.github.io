// biome-ignore lint/suspicious/noShadowRestrictedNames: <toString from mdast-util-to-string>
import { toString } from "mdast-util-to-string";
import getReadingTime from "reading-time";

// reading-time already counts every CJK character as a word. 300 characters a
// minute sits between the English default of 200 words and the usual Chinese
// reading speed of 300 to 500 characters.
const WORDS_PER_MINUTE = 300;

export function remarkReadingTime() {
	return (tree, { data }) => {
		const textOnPage = toString(tree);
		const readingTime = getReadingTime(textOnPage, {
			wordsPerMinute: WORDS_PER_MINUTE,
		});
		data.astro.frontmatter.minutes = Math.max(
			1,
			Math.round(readingTime.minutes),
		);
		data.astro.frontmatter.words = readingTime.words;
	};
}
