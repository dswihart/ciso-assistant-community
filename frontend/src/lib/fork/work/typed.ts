// Knows whether a field holds something that a person typed, in every form and card of the app.

/** Searches and filters hold no work, and the text in a list of choices only filters it. */
const NO_WORK =
	'[type="search"], [role="searchbox"], [role="combobox"], [type="password"], [data-scope="popover"] [type="date"], #record-period';

/**
 * Small cards with a button of their own to save, which say nothing when they are left: the tier of a vendor,
 * whether an impact assessment is needed, a commitment, and the value of a metric. What is chosen in a list
 * counts there too. In other places such a list is often a filter.
 */
const CARDS = ['tier-card', 'dpia-screening-card', 'commitment-panel', 'record-value-strip'].map(
	(name) => `[data-testid="${name}"]`
);
const TEXTS = ['input', 'textarea', '[contenteditable]'];
const IN_CARDS = [...TEXTS, 'select'].flatMap((field) => CARDS.map((card) => `${card} ${field}`));

/** What a field held before somebody typed there. Its value in the page says nothing: Svelte sets it later. */
const before = new WeakMap<Element, string>();

const textOf = (field: Element): string =>
	((field as Partial<HTMLInputElement>).value ?? field.textContent ?? '').trim();

function remember({ target }: Event) {
	const isField =
		target instanceof HTMLElement &&
		(target.matches('input, textarea, select') || target.isContentEditable);
	if (isField && !before.has(target)) before.set(target, textOf(target));
}

/** @returns a function that ends it */
export function watchTyping(): () => void {
	// Safari gives a list no focus when it is pressed.
	const events = ['pointerdown', 'focusin', 'beforeinput'];
	for (const name of events) document.addEventListener(name, remember, true);
	return () => {
		for (const name of events) document.removeEventListener(name, remember, true);
	};
}

const typedIn = (fields: string[]): Element[] =>
	[...document.querySelectorAll(fields.join())].filter(
		(field) => before.has(field) && !field.matches(NO_WORK) && textOf(field) !== before.get(field)
	);

export const hasTyped = (): boolean => typedIn([...TEXTS, ...IN_CARDS]).length > 0;

/** Whether one of the small cards holds an entry that is not saved. */
export const hasTypedInCard = (): boolean => typedIn(IN_CARDS).length > 0;

/**
 * The server has these values now, so a field that shows one of them holds no unsaved text. When two fields
 * show the same one, nobody knows which was sent.
 */
export function areStored(values: unknown[], form?: Element | null) {
	const typed = typedIn([...TEXTS, ...IN_CARDS]).filter((field) => !form || form.contains(field));
	for (const value of values) {
		const text = ['string', 'number'].includes(typeof value) ? String(value).trim() : '';
		const same = text ? typed.filter((field) => textOf(field) === text) : [];
		if (same.length === 1) before.set(same[0], text);
	}
}
