import { TEXT_SIZE_CHANGED } from './textSize.js';

// The header of the Enterprise Edition has no mark. It stands in the pinned box after the sidebar.
export const HEADER = '[data-app-header], .sidebar ~ .sticky';

/**
 * How many pixels at the top of the window stay covered by the app header.
 *
 * Wide window: the whole header is pinned. Below 1024px only its row with the menu button and the
 * title. In a short window (landscape phone, high zoom) nothing.
 */
export function pinnedHeight(): number {
	let covered = 0;
	for (const el of document.querySelectorAll(HEADER)) {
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
	for (const el of document.querySelectorAll(HEADER)) observer.observe(el);
	window.addEventListener('resize', measure);
	// With large text the header is not pinned.
	window.addEventListener(TEXT_SIZE_CHANGED, measure);
	return () => {
		observer.disconnect();
		window.removeEventListener('resize', measure);
		window.removeEventListener(TEXT_SIZE_CHANGED, measure);
	};
}
