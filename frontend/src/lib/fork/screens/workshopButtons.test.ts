import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const css = readFileSync('src/lib/fork/screens/workshopButtons.css', 'utf8');
const page = readFileSync(
	'src/routes/(app)/(internal)/ebios-rm/[id=uuid]/report/+page.svelte',
	'utf8'
);

it('the report of an EBIOS RM study brings the marks of its style sheet', () => {
	expect(page).toContain("import '#lib/fork/screens/workshopButtons.css';");
	for (const mark of ['workshop-report', 'workshop-buttons']) {
		expect(css).toContain(`.${mark}`);
		expect(page.match(new RegExp(`class="${mark}\\b`, 'g'))).toHaveLength(1);
	}
	// The numbers in the style sheet count on these.
	expect(page).toMatch(/class="workshop-report [^"]*\bpx-8 [^"]*\bmax-w-5xl mx-auto\b/);
	expect(page).toMatch(/class="workshop-buttons fixed top-36 right-\[max\(2rem,/);
});

it('puts the buttons below the header, however high its title is', () => {
	expect(css).toContain('top: max(9rem, calc(var(--pinned-header, 0px) + 0.5rem));');
	expect(page).toContain('style="--pinned-header: {headerHeight}px"');
	expect(page).toContain('watchPinnedHeader((height) => (headerHeight = height))');
});

it('changes nothing on paper and nothing on a phone', () => {
	expect(css.replace(/\/\*[\s\S]*?\*\//g, '').trim()).toMatch(
		/^@media screen and \(width >= 48rem\) \{[\s\S]*\n\}$/
	);
});

/** What stays free at the right of the text, and what the buttons take: both from the edge of the window. */
it.each([768, 1024, 1180, 1280, 1366, 1440, 1536, 1920, 2560])(
	'keeps the text beside the buttons at %i px',
	(width) => {
		const rule = /padding-right: max\(2rem, ([\d.]+)rem - \(100% - min\(64rem, 100%\)\) \/ 2\)/;
		const room = Number(rule.exec(css)?.[1]) * 16;
		for (const menu of [256, 28]) {
			const beside = width - menu - 64;
			const margin = (beside - Math.min(1024, beside)) / 2;
			const padding = Math.max(32, room - margin);
			// 97px wide and 32px from the edge.
			expect(32 + margin + padding).toBeGreaterThanOrEqual(97 + 32);
			if (margin >= 80) expect(padding).toBe(32);
		}
	}
);
