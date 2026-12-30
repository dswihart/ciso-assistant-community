import { derived, readable } from 'svelte/store';
import { TEXT_SIZE_CHANGED } from '#lib/fork/screens/textSize.js';

/**
 * Calls back whenever the window starts or stops matching the query. Returns the function that stops it.
 *
 * When the font size of the browser changes while the app is open, Chromium moves the layout to the new
 * widths but sends no `change` for a query in rem. So the answer is read again at the sign of textSize.ts.
 */
export function onMatchChange(query: string, report: (matches: boolean) => void): () => void {
	if (typeof window === 'undefined' || !window.matchMedia) return () => {};
	const mql = window.matchMedia(query);
	let last = mql.matches;
	const look = () => {
		const now = window.matchMedia(query).matches;
		if (now === last) return;
		last = now;
		report(now);
	};
	mql.addEventListener?.('change', look);
	window.addEventListener(TEXT_SIZE_CHANGED, look);
	return () => {
		mql.removeEventListener?.('change', look);
		window.removeEventListener(TEXT_SIZE_CHANGED, look);
	};
}

/** True while the window matches the query. SSR-safe: false on the server. */
const matches = (query: string) =>
	readable(false, (set) => {
		if (typeof window === 'undefined' || !window.matchMedia) return;
		set(window.matchMedia(query).matches);
		return onMatchChange(query, set);
	});

/**
 * True below the given width in px at the usual text size. In rem, as in the breakpoints of Tailwind:
 * with a larger font size in the browser the layout for a narrow window starts earlier, and what the
 * code does has to change at the same width as what the style sheet does.
 */
const below = (width: number) => `screen and (width < ${width / 16}rem)`;
const isBelow = (width: number) => matches(below(width));

/** True while textSize.ts has set its mark: large text, and no room for it. */
const isTextLarge = readable(false, (set) => {
	if (typeof window === 'undefined') return;
	const look = () => set(document.documentElement.dataset.text === 'large');
	look();
	window.addEventListener(TEXT_SIZE_CHANGED, look);
	return () => window.removeEventListener(TEXT_SIZE_CHANGED, look);
});

export const BELOW_MD = below(768);

/** Below the Tailwind `sm` breakpoint (640px). */
export const isBelowSm = isBelow(640);
/** Below the Tailwind `md` breakpoint (768px): the sidebar is a drawer over the page and the
 *  content uses its compact layout. */
export const isBelowMd = matches(BELOW_MD);
/**
 * The breakpoint `xl` (1280px), below which the bars of a page are not pinned. Under the mark for large
 * text large-text.css does not pin them in a wider window either, so it counts as below.
 */
export const isBelowXl = derived([isBelow(1280), isTextLarge], ([below, large]) => below || large);
/**
 * Where a message comes at the top: below the breakpoint `md`, and on every phone and tablet. At the bottom
 * it would lie on the last fields and the save buttons of a form, and there is no more room to scroll.
 */
export const isToastOnTop = matches(`${BELOW_MD}, screen and (pointer: coarse)`);
