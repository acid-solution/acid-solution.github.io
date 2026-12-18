import { type CollectionEntry, getCollection } from "astro:content";

export type Plan = CollectionEntry<"plans">;

/** What names a period in its address: the file name, without the extension Astro keeps in the id. */
export const keyOf = (plan: Plan) => plan.id.replace(/\.(md|mdx)$/, "");

/**
 * Every plan, newest first. The file names give the order, so that correcting a typo
 * in an old one never turns it into the latest again.
 */
export async function getPlans(): Promise<Plan[]> {
	const plans = await getCollection("plans");
	return plans.sort((a, b) =>
		keyOf(b).localeCompare(keyOf(a), "en", { numeric: true }),
	);
}

/** 2026-12-18 as "2026 年 12 月 18 日". A date in the front matter is stored as UTC midnight. */
export function formatPlanDate(date: Date): string {
	return `${date.getUTCFullYear()} 年 ${date.getUTCMonth() + 1} 月 ${date.getUTCDate()} 日`;
}
