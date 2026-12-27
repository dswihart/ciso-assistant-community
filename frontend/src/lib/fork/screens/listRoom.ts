/**
 * The open list of a select field keeps clear of the buttons that end the form.
 *
 * It opens below its field and lay over "Save" when the field is one of the last ones. A press that was
 * meant for "Save" then chose something in the list. Now the list ends above these buttons. With too
 * little room there it opens above the field, and the name of the field stays free, because a press on it
 * closes the list (labelPress.ts). A list that does not reach the buttons stays as it was.
 */
import { pinnedHeight } from './pinnedHeader';

const ENDS = '[data-testid="save-button"], [data-testid="cancel-button"], button[type="submit"]';
const BAR = '.sticky.bottom-0, .fixed.inset-x-0.bottom-0';
const DIALOG = '.modal-backdrop, [role="dialog"], dialog';
/** Between the list and what is next to it. */
const GAP = 8;
/** So many lines are enough to choose from. The half line shows that there are more. */
const LINES = 3.5;

/** The upper edge, in the window, of the buttons that end the form of this field. */
export function endOfForm(field: Element): number {
	const scope = field.closest('form') ?? field.closest(DIALOG);
	const { left, right, bottom } = field.getBoundingClientRect();
	const tops = [...(scope?.querySelectorAll(ENDS) ?? [])]
		.filter((button) => field.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING)
		.map((button) => ({ own: button, whole: button.closest(BAR) ?? button }))
		// The bar is as wide as the form, also where it has no button.
		.filter(({ own, whole }) => {
			const box = whole.getBoundingClientRect();
			return own.getBoundingClientRect().height && box.left < right && box.right > left;
		})
		.map(({ whole }) => whole.getBoundingClientRect().top)
		// A field that is behind the pinned bar comes out of there by itself (saveBar.ts).
		.filter((top) => top >= bottom);
	return Math.min(Infinity, ...tops);
}

/**
 * Where the list goes, and how high it may be. `null`: it does not reach the buttons.
 * @param full the height of the whole list
 * @param least the height that is enough to choose from
 * @param before where the list is now, so that it does not jump while the page moves
 */
export function placeOf(
	{ below, above, full, least }: { below: number; above: number; full: number; least: number },
	before: 'above' | 'below' | null = null
): { side: 'above' | 'below'; height: number } | null {
	if (before !== 'above' && full <= below) return null;
	const enough = Math.min(full, least);
	let side: 'above' | 'below' = 'below';
	if (before === 'above' ? above >= enough : below < enough && above > below) side = 'above';
	return {
		side,
		height: Math.floor(Math.max(0, Math.min(full, side === 'above' ? above : below)))
	};
}

const scrolls = (box: Element) => /auto|scroll/.test(getComputedStyle(box).overflowY);

/** The nearest box that scrolls with the field, or else the page. */
function scroller(field: Element): Element {
	for (let box = field.parentElement; box && box !== document.body; box = box.parentElement)
		if (scrolls(box) && box.scrollHeight > box.clientHeight + 1) return box;
	return document.scrollingElement ?? document.documentElement;
}

/** The highest line that a list above the field can reach and still be seen. */
function highest(field: Element, inPlace: boolean): number {
	// With its keyboard open, a phone shows only a part of the window.
	let line = Math.max(0, window.visualViewport?.offsetTop ?? 0);
	if (!field.closest(DIALOG)) line = Math.max(line, pinnedHeight());
	for (let box = field.parentElement; box && box !== document.body; box = box.parentElement)
		if (inPlace && !/visible|clip/.test(getComputedStyle(box).overflowY))
			line = Math.max(line, box.getBoundingClientRect().top);
	return line;
}

/** For an open list. `field` is the box of the select field. Returns the function that stops it. */
export function listRoom(field: HTMLElement): () => void {
	const input = field.querySelector('input[role="combobox"]');
	const list = document.getElementById(input?.getAttribute('aria-controls') ?? '');
	if (!list) return () => {};
	const { style } = list;
	// A list that hangs at <body> is placed by its own code, in the window.
	const inPlace = field.contains(list);
	const label = document.querySelector(`label[for="${CSS.escape(input?.id ?? '')}"]`);
	let before: 'above' | 'below' | null = null;
	let most = 0;

	const clear = () => {
		style.removeProperty('max-height');
		if (inPlace) for (const name of ['top', 'bottom', 'margin']) style.removeProperty(name);
	};
	/** The height of the whole list, within what the list allows by itself. */
	const whole = () => Math.min(most, list.scrollHeight + list.offsetHeight - list.clientHeight);
	const place = () => {
		const box = field.getBoundingClientRect();
		const end = endOfForm(field);
		if (end === Infinity || (!inPlace && end > window.innerHeight)) return clear();
		const line = list.querySelector('li')?.getBoundingClientRect().height ?? 0;
		if (!line) return;
		const full = whole();
		const start = Math.min(box.top, label?.getBoundingClientRect().top ?? box.top);
		const now = placeOf(
			{
				below: end - box.bottom - 2 * GAP,
				above: start - highest(field, inPlace) - GAP - GAP / 2,
				full,
				least: LINES * line
			},
			before
		);
		before = now?.side ?? null;
		if (!now) return clear();
		style.maxHeight = `${now.height}px`;
		const up = now.side === 'above';
		if (inPlace) {
			style.top = up ? 'auto' : '';
			style.bottom = up ? `${Math.round(box.bottom - start + GAP / 2)}px` : '';
			style.margin = up ? '0' : '';
		} else if (up) {
			const margin = parseFloat(getComputedStyle(list).marginTop) || 0;
			style.top = `${start - GAP / 2 - margin - Math.min(full, now.height)}px`;
		} else style.top = `${box.bottom}px`;
	};
	const measure = () => {
		clear();
		most = parseFloat(getComputedStyle(list).maxHeight) || Infinity;
		place();
	};
	// Not for the list itself: people scroll in it.
	const onScroll = (event: Event) => event.target !== list && place();

	measure();
	// A field high up in a short window: the page moves until there is room above it. Not at once, or the
	// press that has opened the list would end beside the field.
	const later = setTimeout(() => {
		const line = list.querySelector('li')?.getBoundingClientRect().height ?? 0;
		const { height } = list.getBoundingClientRect();
		const missing = Math.min(LINES * line, whole()) - height;
		const page = scroller(field);
		if (before && missing > 1 && page.scrollTop >= missing) {
			before = 'above';
			page.scrollBy({ top: -missing, behavior: 'instant' });
			place();
		}
	}, 250);
	// The entries can come later, and chosen values make the field higher. In the next frame, because the
	// browser reports an error when an observer changes what it watches.
	let frame = 0;
	const soon = () => {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(place);
	};
	const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(soon);
	sizes?.observe(list);
	sizes?.observe(field);
	window.addEventListener('scroll', onScroll, true);
	window.addEventListener('resize', measure);
	window.visualViewport?.addEventListener('resize', place);
	return () => {
		clearTimeout(later);
		cancelAnimationFrame(frame);
		sizes?.disconnect();
		window.removeEventListener('scroll', onScroll, true);
		window.removeEventListener('resize', measure);
		window.visualViewport?.removeEventListener('resize', place);
		clear();
	};
}
