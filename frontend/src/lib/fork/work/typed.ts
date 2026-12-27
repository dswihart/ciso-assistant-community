// Knows whether a field holds something that a person typed, in every form and card of the app.

/** Searches and filters hold no work, and the text in a list of choices only filters it. */
const NO_WORK =
	'[type="search"], [role="searchbox"], [role="combobox"], [type="password"], [data-scope="popover"] [type="date"]';

/** What a field held before somebody typed there. Its value in the page says nothing: Svelte sets it later. */
const before = new WeakMap<Element, string>();

const textOf = (field: Element): string =>
	((field as Partial<HTMLInputElement>).value ?? field.textContent ?? '').trim();

function remember({ target }: Event) {
	const isField =
		target instanceof HTMLElement &&
		(target.matches('input, textarea') || target.isContentEditable);
	if (isField && !before.has(target)) before.set(target, textOf(target));
}

/** @returns a function that ends it */
export function watchTyping(): () => void {
	const events = ['focusin', 'beforeinput'];
	for (const name of events) document.addEventListener(name, remember, true);
	return () => {
		for (const name of events) document.removeEventListener(name, remember, true);
	};
}

export const hasTyped = (): boolean =>
	[...document.querySelectorAll('input, textarea, [contenteditable]')].some(
		(field) => before.has(field) && !field.matches(NO_WORK) && textOf(field) !== before.get(field)
	);
