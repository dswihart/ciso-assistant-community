/** What the Tab key stops at. */
const FOCUSABLE = [
	'a[href]',
	'button:not([disabled])',
	'input:not([disabled]):not([type="hidden"])',
	'select:not([disabled])',
	'textarea:not([disabled])',
	'summary',
	'iframe',
	'[contenteditable="true"]',
	'[tabindex]'
].join(',');

export const visible = (el: Element) =>
	typeof el.checkVisibility === 'function'
		? el.checkVisibility({ visibilityProperty: true })
		: true;

export function stops(root: Element): HTMLElement[] {
	return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
		(el) => el.tabIndex >= 0 && !el.closest('[inert]') && visible(el)
	);
}
