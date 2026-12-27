import { pinnedHeight } from './pinnedHeader';

/**
 * The bars with the save buttons that stay at the bottom of the window: in a form, in the editor of a
 * portal and in the import of data. They lie over what scrolls behind them, and the browser does not
 * know that: it takes a field behind such a bar for visible.
 */
const BARS = 'form .sticky.bottom-0, .fixed.inset-x-0.bottom-0, .card.sticky.bottom-3';
const DIALOG = '.modal-backdrop, [role="dialog"], dialog';
/** Room for the line around a field that has the focus. */
const GAP = 8;

const topOf = (bar: Element) => bar.getBoundingClientRect().top;

/**
 * The bar that can lie over this element. It comes after it, in the same dialog or on the same page. A
 * table in a form can bring a second one, so the highest counts.
 */
function barOver(element: Element): HTMLElement | null {
	const dialog = element.closest(DIALOG);
	return [...document.querySelectorAll<HTMLElement>(BARS)]
		.filter(
			(bar) =>
				element.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING &&
				!element.contains(bar) &&
				bar.closest(DIALOG) === dialog &&
				// On a phone, in a short window and with large text most of them stand at the end of the form.
				['sticky', 'fixed'].includes(getComputedStyle(bar).position) &&
				bar.getBoundingClientRect().height > 0
		)
		.reduce<HTMLElement | null>(
			(high, bar) => (high && topOf(high) <= topOf(bar) ? high : bar),
			null
		);
}

/** The lowest line at which this element can be seen: the bar over it, or the end of the window. */
export function lowestLine(element: Element): number {
	const bar = barOver(element);
	return Math.min(window.innerHeight, bar ? topOf(bar) : Infinity);
}

/** What scrolls the element and leaves the bar in its place. */
function scrollerOf(element: Element, bar: Element): Element {
	for (let box = element.parentElement; box; box = box.parentElement) {
		if (!box.contains(bar) || box.scrollHeight <= box.clientHeight) continue;
		if (/auto|scroll/.test(getComputedStyle(box).overflowY)) return box;
	}
	return document.scrollingElement ?? document.documentElement;
}

/** Moves the page up when a bar lies over the element. Its upper edge always stays in sight. */
export function liftAboveBar(element: Element) {
	const bar = barOver(element);
	if (!bar) return;
	const line = topOf(bar);
	const highest = (element.closest(DIALOG) ? 0 : pinnedHeight()) + GAP;
	// The input of a select field is only a part of the box that people see. With many chosen values the
	// box can be higher than the room, and then the input counts.
	const box = element.closest('.multiselect')?.getBoundingClientRect();
	const { top, bottom } =
		box && box.height + GAP < line - highest ? box : element.getBoundingClientRect();
	// Further down it is not behind the bar but out of the window, where somebody wants it to be.
	if (bottom <= line || top >= window.innerHeight) return;
	const by = Math.min(bottom + GAP - line, top - highest);
	if (by > 0) scrollerOf(element, bar).scrollBy({ top: by, behavior: 'instant' });
}

let led = false;
/** Gives the focus for a caller that scrolls by itself. */
export function focusOnly(element: HTMLElement) {
	led = true;
	element.focus({ preventScroll: true });
	led = false;
}

/** From now on, what gets the focus does not stay behind a bar. Returns the function that stops it. */
export function watchSaveBar(): () => void {
	let pressed = false;
	let planned = 0;
	let moved = false;

	// Safari scrolls to a field outside of the window only after the next frame, down to the edge of the
	// window and so behind the bar.
	const look = (again: number) => {
		planned = requestAnimationFrame(() => {
			const now = document.activeElement;
			if (!now) return;
			if (again && now.getBoundingClientRect().top >= window.innerHeight) look(again - 1);
			else liftAboveBar(now);
		});
	};
	const plan = () => {
		moved = false;
		cancelAnimationFrame(planned);
		look(10);
	};
	const onFocus = () => {
		if (led) return;
		// Not while the button of the mouse is down: the page would move away below it.
		if (pressed) moved = true;
		else plan();
	};
	const onDown = () => ((pressed = true), (moved = false));
	const onUp = () => {
		pressed = false;
		if (moved) plan();
	};
	// Not "focusin": Safari does not send it for a date.
	document.addEventListener('focus', onFocus, true);
	document.addEventListener('pointerdown', onDown, true);
	document.addEventListener('pointerup', onUp, true);
	document.addEventListener('pointercancel', onUp, true);
	return () => {
		cancelAnimationFrame(planned);
		document.removeEventListener('focus', onFocus, true);
		document.removeEventListener('pointerdown', onDown, true);
		document.removeEventListener('pointerup', onUp, true);
		document.removeEventListener('pointercancel', onUp, true);
	};
}
