/**
 * How many pixels at the top of the window stay covered by the app header.
 *
 * Wide window: the whole header is pinned. Below 1024px only its row with the menu button and the
 * title. In a short window (landscape phone, high zoom) nothing.
 */
export function pinnedHeight(): number {
	let covered = 0;
	for (const el of document.querySelectorAll('[data-app-header]')) {
		if (getComputedStyle(el).position === 'sticky')
			covered = Math.max(covered, el.getBoundingClientRect().height);
	}
	return covered;
}

/** Calls back with the pinned height now and after every change. Returns the function that stops it. */
export function watchPinnedHeader(report: (height: number) => void): () => void {
	const measure = () => report(pinnedHeight());
	measure();
	const observer = new ResizeObserver(measure);
	for (const el of document.querySelectorAll('[data-app-header]')) observer.observe(el);
	window.addEventListener('resize', measure);
	return () => {
		observer.disconnect();
		window.removeEventListener('resize', measure);
	};
}
