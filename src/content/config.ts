import { defineCollection, z } from "astro:content";

const postsCollection = defineCollection({
	schema: z.object({
		title: z.string(),
		published: z.date(),
		updated: z.date().optional(),
		draft: z.boolean().optional().default(false),
		description: z.string().optional().default(""),
		image: z.string().optional().default(""),
		tags: z.array(z.string()).optional().default([]),
		category: z.string().optional().nullable().default(""),
		lang: z.string().optional().default(""),

		/* For internal use */
		prevTitle: z.string().default(""),
		prevSlug: z.string().default(""),
		nextTitle: z.string().default(""),
		nextSlug: z.string().default(""),
	}),
});

// One file per stretch of time, see src/content/plans/. What a file is named decides
// its address and its place in the order; the fields only say what to show.
const planItem = z.object({
	title: z.string(),
	note: z.string().optional(),
});

const planDirection = z.object({
	title: z.string(),
	progress: z.string().optional(),
	nextStep: z.string().optional(),
	review: z.string().optional(),
});

const plansCollection = defineCollection({
	schema: z.object({
		period: z.string(),
		updated: z.date(),
		summary: z.string().optional(),
		review: z.string().optional(),
		directions: z.array(planDirection).optional(),
		doing: z.array(planItem).default([]),
		next: z.array(planItem).default([]),
		done: z.array(planItem).default([]),
	}),
});

export const collections = {
	posts: postsCollection,
	plans: plansCollection,
};
