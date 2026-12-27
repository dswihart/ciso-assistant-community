import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { goToError } from './errorInSight';

const screen = (width: number, calm = false) =>
	vi.stubGlobal('matchMedia', (query: string) => ({
		matches: query.includes('reduced-motion')
			? calm
			: width < 16 * Number(/width < ([\d.]+)rem/.exec(query)?.[1]),
		addEventListener() {},
		removeEventListener() {}
	}));

let message: HTMLElement;
let field: HTMLElement;
const focus = vi.spyOn(HTMLElement.prototype, 'focus');
const scroll = vi.fn();

const at = (element: HTMLElement, top: number) =>
	vi
		.spyOn(element, 'getBoundingClientRect')
		.mockReturnValue({ top, bottom: top + 40, height: 40 } as DOMRect);

beforeEach(() => {
	document.body.innerHTML = '<form><p>Missing</p><input /></form>';
	message = document.querySelector('p')!;
	field = document.querySelector('input')!;
	Element.prototype.scrollIntoView = scroll;
	vi.clearAllMocks();
});
afterEach(() => vi.unstubAllGlobals());

it.each([390, 820, 1180])('goes to field and message at once on a screen of %i px', (width) => {
	screen(width);
	goToError(message, field);
	expect(document.activeElement).toBe(field);
	// Only one of the two scrolls.
	expect(focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
	expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'center', behavior: 'smooth' });
	expect(scroll.mock.contexts[0]).toBe(message);
});

it('gives the focus to a message that belongs to no field', () => {
	screen(390);
	goToError(message, null);
	expect(document.activeElement).toBe(message);
	expect(scroll.mock.contexts[0]).toBe(message);
});

it('does not glide when the person wants less movement', () => {
	screen(390, true);
	goToError(message, field);
	expect(scroll).toHaveBeenCalledWith({ block: 'center', behavior: 'auto' });
});

it('moves the page from 1280 px on only when message or field is out of sight', () => {
	screen(1280);
	at(message, 100);
	const place = at(field, 150);
	goToError(message, field);
	expect(document.activeElement).toBe(field);
	expect(scroll).not.toHaveBeenCalled();
	place.mockReturnValue({ top: 5000, bottom: 5040 } as DOMRect);
	goToError(message, field);
	expect(scroll).toHaveBeenCalledOnce();
});
