import { endOfMessages } from './messageRoom';
import { pinnedHeight } from './pinnedHeader';
import { watchSavePress } from './savePress';

/**
 * The bars that stay at the bottom of the window: the save buttons in a form, in the editor of a portal
 * and in the import of data, and the row with the page numbers of a table. They lie over what scrolls
 * behind them, and the browser does not know that: it takes a field behind such a bar for visible.
 */
const BARS = '.sticky.bottom-0, .fixed.inset-x-0.bottom-0, .card.sticky.bottom-3';
const DIALOG = '.modal-backdrop, [role="dialog"], dialog';
/** Room for the line around a field that has the focus. */
const GAP = 8;

const topOf = (bar: Element) => bar.getBoundingClientRect().top;
/** Of two tables side by side, the row with the page numbers of one never lies over the other. */
const isBeside = (bar: Element, element: Element) => {
	const [a, b] = [bar.getBoundingClientRect(), element.getBoundingClientRect()];
	return a.right <= b.left || a.left >= b.right;
};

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
				bar.getBoundingClientRect().height > 0 &&
				!isBeside(bar, element) &&
				// That of a table further down is not in the window yet.
				topOf(bar) < window.innerHeight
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

const page = () => document.scrollingElement ?? document.documentElement;

/** The nearest box around the element that scrolls and passes this test, or else the page. */
function scrollerOf(element: Element, fits: (box: Element) => boolean): Element {
	for (let box = element.parentElement; box; box = box.parentElement) {
		if (!fits(box) || box.scrollHeight <= box.clientHeight) continue;
		if (/auto|scroll/.test(getComputedStyle(box).overflowY)) return box;
	}
	return page();
}

/** In the header, in the menu at the side or in a pinned row: that stays where it is when the page moves. */
function isPinned(element: Element): boolean {
	let pinned = false;
	for (let box: Element | null = element; box && !box.matches(DIALOG); box = box.parentElement) {
		const { position, top, overflowY } = getComputedStyle(box);
		if (position === 'fixed') return true;
		// The names of the columns are pinned to the box of their table, and that moves with the page.
		if (/auto|scroll|hidden/.test(overflowY) && box !== document.body && box !== page())
			pinned = false;
		// The last column of a wide table is sticky to the side only.
		if (position === 'sticky' && !['', 'auto'].includes(top)) pinned = true;
	}
	return pinned;
}

/**
 * The highest line at which this element can be seen: below the header and the messages under it, or where
 * its dialog begins.
 */
function highestLine(element: Element): number {
	if (!element.closest(DIALOG))
		return isPinned(element) ? 0 : Math.max(pinnedHeight(), endOfMessages(element));
	return Math.max(0, scrollerOf(element, () => true).getBoundingClientRect().top);
}

/**
 * Moves the page when a bar lies over the element from below or the header from above, or when only a part
 * of a select field is in the window. The browser takes it for visible in these cases. What is too high
 * for the room above a bar keeps its upper edge below the header.
 */
export function keepInSight(element: Element, again = true) {
	const bar = barOver(element);
	const line = lowestLine(element);
	const edge = highestLine(element);
	const highest = edge + GAP;
	// The input of a select field is only a part of the box that people see. With many chosen values the
	// box can be higher than the room, and then the input counts.
	const own = element.getBoundingClientRect();
	const whole = element.closest('.multiselect')?.getBoundingClientRect() ?? own;
	// Under the header the place of the bar says nothing: that of a short table is up there too.
	const room =
		whole.top < edge
			? window.innerHeight - highest - (bar?.getBoundingClientRect().height ?? 0)
			: line - highest;
	const { top, bottom } = whole.height + GAP < room ? whole : own;
	// Out of the window it is not behind anything, and somebody wants it to be there.
	if (bottom <= 0 || top >= window.innerHeight) return;
	const scroll = (by: number, fits: (box: Element) => boolean) =>
		scrollerOf(element, fits).scrollBy({ top: by, behavior: 'instant' });
	// In a dialog the box counts that has room to scroll. Some tables can scroll by a pixel.
	const inDialog = Boolean(element.closest(DIALOG));
	// What fills the room, such as a long text or a whole tab, moves with what somebody does in it.
	const fitsIn = bottom - top <= room;
	if (top < edge) {
		if (fitsIn) scroll(top - highest, (box) => inDialog && box.scrollTop > 1);
	} else if (bottom > line) {
		const by = Math.min(bottom + GAP - line, top - highest);
		if (bar && by > 0) {
			scroll(by, (box) => box.contains(bar));
			// The row of page numbers can come up a little too, until it is at its place in the window.
			const moved = line - lowestLine(element);
			if (again && moved > 0 && moved < by) keepInSight(element, false);
		} else if (!bar && fitsIn && !isPinned(element))
			scroll(by, (box) => inDialog && box.scrollTop + box.clientHeight < box.scrollHeight - 1);
	}
}

let led = false;
/** Gives the focus for a caller that scrolls by itself. */
export function focusOnly(element: HTMLElement) {
	led = true;
	element.focus({ preventScroll: true });
	led = false;
}

/**
 * From now on, what gets the focus does not stay behind a bar or the header, and a press on "Save" is not
 * lost (savePress.ts). Returns the function that stops it.
 */
export function watchSaveBar(): () => void {
	let pressed = false;
	let planned = 0;
	let moved = false;

	// Safari scrolls to a field outside of the window only after the next frame, just to the edge of the
	// window and so behind the bar or the header.
	const look = (again: number) => {
		planned = requestAnimationFrame(() => {
			const now = document.activeElement;
			if (!now) return;
			const { top, bottom } = now.getBoundingClientRect();
			if (again && (top >= window.innerHeight || bottom <= 0)) look(again - 1);
			else keepInSight(now);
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
	const stopPress = watchSavePress();
	// Not "focusin": Safari does not send it for a date.
	document.addEventListener('focus', onFocus, true);
	document.addEventListener('pointerdown', onDown, true);
	document.addEventListener('pointerup', onUp, true);
	document.addEventListener('pointercancel', onUp, true);
	return () => {
		stopPress();
		cancelAnimationFrame(planned);
		document.removeEventListener('focus', onFocus, true);
		document.removeEventListener('pointerdown', onDown, true);
		document.removeEventListener('pointerup', onUp, true);
		document.removeEventListener('pointercancel', onUp, true);
	};
}
