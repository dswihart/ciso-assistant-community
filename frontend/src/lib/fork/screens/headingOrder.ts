/**
 * Headings without a gap in their levels.
 *
 * Every page has its title as the main heading. Many pages go on with an <h3> or <h4>, because of its
 * size. A screen reader then tells of levels that are not there. The page keeps its elements and its
 * looks: `aria-level` says the level that a heading really has.
 */

/**
 * The level of each heading, in the order of the page: at most one below the heading it belongs to.
 * Headings of the same kind under the same heading stay equal.
 */
export function levelsWithoutGap(found: number[]): number[] {
	const open: { found: number; level: number }[] = [];
	return found.map((own) => {
		while (open.length && open[open.length - 1].found >= own) open.pop();
		const above = open.at(-1);
		const level = above ? Math.min(own, above.level + 1) : own;
		open.push({ found: own, level });
		return level;
	});
}

const HEADINGS = 'h1, h2, h3, h4, h5, h6';

const visible = (el: Element) =>
	typeof el.checkVisibility === 'function'
		? el.checkVisibility({ visibilityProperty: true })
		: true;

/** Keeps the levels right while the page changes. Returns the function that stops it. */
export function watchHeadings(root: HTMLElement = document.body): () => void {
	if (typeof MutationObserver === 'undefined') return () => {};
	// The headings whose level was set here. A level that the page itself sets is left alone.
	const ours = new Set<Element>();

	const update = () => {
		const headings = [...root.querySelectorAll(HEADINGS)].filter(
			(el) => (ours.has(el) || !el.hasAttribute('aria-level')) && !el.hasAttribute('role')
		);
		const shown = headings.filter(visible);
		const levels = levelsWithoutGap(shown.map((el) => Number(el.tagName[1])));
		shown.forEach((el, index) => {
			const level = String(levels[index]);
			if (level === el.tagName[1]) {
				if (ours.delete(el)) el.removeAttribute('aria-level');
			} else {
				ours.add(el);
				if (el.getAttribute('aria-level') !== level) el.setAttribute('aria-level', level);
			}
		});
		for (const el of ours) if (!el.isConnected) ours.delete(el);
	};

	// A page is built in many small steps: one look at it after them is enough.
	let timer: ReturnType<typeof setTimeout> | undefined;
	const soon = () => {
		clearTimeout(timer);
		timer = setTimeout(update, 100);
	};
	// "hidden" is how the panels of the tabs come and go.
	const observer = new MutationObserver(soon);
	observer.observe(root, {
		childList: true,
		subtree: true,
		attributes: true,
		attributeFilter: ['hidden']
	});
	update();
	return () => {
		observer.disconnect();
		clearTimeout(timer);
	};
}
