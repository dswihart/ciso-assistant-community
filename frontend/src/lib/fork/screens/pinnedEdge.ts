/**
 * A table that is wider than its box keeps the buttons of a row at its end, above the columns (access.css).
 * Where they begin they cut a column in two, and half a date reads like another date. Here the space beside
 * the text of the columns changes by a few pixels: the cut column fits before the buttons, or else it
 * begins behind them and comes with the scrolling.
 *
 * The same after scrolling: it comes to rest where a column ends at the buttons, and what gets the focus
 * is scrolled to the side of the buttons and not below them. A finger does this with the style sheet
 * (`data-pinned` in access.css). That goes to the nearest place, so one notch of a wheel over a wide column
 * would spring back. With a wheel, the keys or the scroll bar the table goes on in the direction it went.
 */

/** The text of two columns stays at least this far apart, as a part of the usual space. */
const NARROWEST = 0.5;

/** The space at each side of the text of a cell. `ends` are the right edges of the columns. */
export function cellSide(ends: number[], buttons: number, side: number): number {
	const cut = ends.findIndex((end) => end > buttons);
	// No column is cut, or the first one alone is wider than the room.
	if (cut < 1 || ends[cut - 1] >= buttons) return side;
	// The space at the right of the last column may lie below the buttons.
	const narrow = side - (ends[cut] - buttons) / (2 * (cut + 1));
	if (narrow >= side * NARROWEST) return narrow;
	return side + (buttons - ends[cut - 1]) / (2 * cut);
}

/** Where the scrolling that ended at `at` comes to rest: at the next of `places`, never back. */
export function restingPlace(at: number, forward: boolean, places: number[]): number {
	if (places.some((place) => Math.abs(place - at) < 1.5)) return at;
	const ahead = places.filter((place) => (forward ? place > at : place < at));
	if (!ahead.length) return at;
	return forward ? Math.min(...ahead) : Math.max(...ahead);
}

/** Longer than between two events of one movement of a wheel. */
const PAUSE = 120;

/** For the box of a table that scrolls to the side. */
export function pinnedEdge(box: HTMLElement) {
	let places: number[] = [];
	let at = box.scrollLeft;
	let forward = true;
	let resting: ReturnType<typeof setTimeout> | undefined;
	const moved = () => {
		clearTimeout(resting);
		if (box.scrollLeft !== at) forward = box.scrollLeft > at;
		at = box.scrollLeft;
	};
	const rest = () => {
		const left = restingPlace(box.scrollLeft, forward, places);
		if (left === box.scrollLeft) return;
		const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
		box.scrollTo({ left, behavior: still ? 'instant' : 'smooth' });
	};
	// A browser without this event leaves the table where it was scrolled to.
	const ended = () => {
		clearTimeout(resting);
		resting = setTimeout(rest, PAUSE);
	};
	box.addEventListener('scroll', moved, { passive: true });
	box.addEventListener('scrollend', ended);
	const fit = () => {
		const table = box.querySelector('table');
		const row = table?.tHead?.rows[0];
		const buttons = row?.querySelector<HTMLElement>('.pinned-end');
		if (!table || !row || !buttons) return;
		table.style.removeProperty('--cell-side');
		delete box.dataset.pinned;
		places = [];
		box.style.removeProperty('scroll-padding-inline-end');
		if (getComputedStyle(buttons).position !== 'sticky' || box.scrollWidth <= box.clientWidth)
			return;
		const start = table.getBoundingClientRect().left;
		const cells = [...row.cells].filter((cell) => cell !== buttons);
		const ends = cells.map((cell) => cell.getBoundingClientRect().right - start);
		const side = parseFloat(getComputedStyle(cells[0]).paddingRight);
		// Where the buttons begin before anybody has scrolled.
		const edge = box.clientWidth - buttons.offsetWidth;
		const now = cellSide(ends, edge, side);
		if (now !== side) table.style.setProperty('--cell-side', `${now}px`);
		box.style.setProperty('scroll-padding-inline-end', `${buttons.offsetWidth}px`);
		box.dataset.pinned = '';
		const last = box.scrollWidth - box.clientWidth;
		const zero = table.getBoundingClientRect().left + edge;
		places = cells
			.map((cell) => cell.getBoundingClientRect().right - zero)
			.filter((place) => place > 0 && place < last);
		places.push(0, last);
	};
	if (typeof ResizeObserver === 'undefined') return;
	const sizes = new ResizeObserver(fit);
	// Safari can be late with the size of a table whose rows have just come, so they are watched as well.
	// While a page opens it can also be late with the next frame, by seconds. So this looks at once and
	// then again.
	let planned = 0;
	const plan = () => {
		fit();
		cancelAnimationFrame(planned);
		planned = requestAnimationFrame(fit);
	};
	const rows = new MutationObserver(plan);
	sizes.observe(box);
	const table = box.querySelector('table');
	if (table) {
		sizes.observe(table);
		rows.observe(table, { childList: true, characterData: true, subtree: true });
	}
	plan();
	return {
		destroy() {
			clearTimeout(resting);
			box.removeEventListener('scroll', moved);
			box.removeEventListener('scrollend', ended);
			cancelAnimationFrame(planned);
			sizes.disconnect();
			rows.disconnect();
		}
	};
}
