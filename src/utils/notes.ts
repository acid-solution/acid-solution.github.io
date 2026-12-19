export type Note = {
	hour: string;
	month: string;
	text: string;
};

const heading = /^## (\d{4}-\d{2}-\d{2}) ([01]\d|2[0-3])\s*$/;

export function loadNotes(files: Record<string, string>): Note[] {
	const notes: (Note & { position: number })[] = [];

	for (const [path, source] of Object.entries(files)) {
		const month = /(?:^|\/)(\d{4}-(?:0[1-9]|1[0-2]))\.md$/.exec(path)?.[1];
		if (!month) throw new Error(`${path}: 随记文件名应是 YYYY-MM.md`);

		let pending:
			| { hour: string; position: number; lines: string[] }
			| undefined;
		const save = () => {
			if (!pending) return;
			const text = pending.lines.join("\n").trim();
			if (!text)
				throw new Error(`${path}:${pending.position}: 这一条随记没有正文`);
			notes.push({
				hour: pending.hour,
				month,
				position: pending.position,
				text,
			});
		};

		for (const [index, line] of source.split(/\r?\n/).entries()) {
			if (!line.startsWith("## ")) {
				pending?.lines.push(line);
				continue;
			}

			save();
			const parsed = heading.exec(line);
			const day = parsed?.[1];
			const hour = parsed?.[2];
			const date = day ? Date.parse(`${day}T00:00:00Z`) : Number.NaN;
			if (
				!day ||
				!hour ||
				!day.startsWith(`${month}-`) ||
				!Number.isFinite(date) ||
				new Date(date).toISOString().slice(0, 10) !== day
			) {
				throw new Error(
					`${path}:${index + 1}: 请使用本月的 ## YYYY-MM-DD HH（北京时间，00–23）`,
				);
			}
			pending = { hour: `${day}T${hour}`, position: index + 1, lines: [] };
		}
		save();
	}

	// Each month lives in one file. If two notes share an hour, the later line wins.
	return notes.sort(
		(a, b) => b.hour.localeCompare(a.hour) || b.position - a.position,
	);
}
