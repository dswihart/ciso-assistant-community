import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { watchSaveBar } from './saveBar';

const get = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

let stop: () => void;
let order: string[];
const sent = vi.fn();

/** What a browser does with a press: the focus moves with the button of the mouse, unless told not to. */
function down(button: HTMLElement, more: MouseEventInit = {}) {
	const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true, ...more });
	if (button.dispatchEvent(event)) button.focus();
	return event;
}
/** Where the press ends: beside the button when a message has moved it. */
const under = (button: HTMLElement) => (get('p') ? get('form') : button);
function press(button: HTMLElement) {
	down(button);
	under(button).click();
}

beforeEach(() => {
	vi.stubGlobal('matchMedia', () => ({ matches: false }));
	document.body.innerHTML = `<form>
			<input id="link" value="abc" />
			<button type="button" id="more">More</button>
			<button type="button" data-testid="cancel-button">Cancel</button>
			<button type="submit"><i>Save</i></button>
		</form><button id="other">Other</button>`;
	order = [];
	const form = get('form');
	form.addEventListener('focusout', () => {
		order.push('checked');
		form.insertAdjacentHTML('afterbegin', '<p class="text-error-500">Enter a link.</p>');
	});
	form.addEventListener('submit', (event) => {
		event.preventDefault();
		order.push('sent');
		sent();
	});
	get('#link').focus();
	sent.mockClear();
	stop = watchSaveBar();
});
afterEach(() => {
	stop();
	vi.unstubAllGlobals();
});

describe('the first press on Save after a wrong entry', () => {
	it('counts, once, and the entry is checked before', () => {
		press(get('[type="submit"]'));
		expect(sent).toHaveBeenCalledOnce();
		expect(order).toEqual(['checked', 'sent']);
		expect(document.activeElement).toBe(get('[type="submit"]'));
	});

	it('counts when it begins on the text of the button', () => {
		const button = get('[type="submit"]');
		if (get('i').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })))
			button.focus();
		expect(order).toEqual([]);
		get('i').click();
		expect(order).toEqual(['checked', 'sent']);
	});

	it('counts for Cancel too', () => {
		const cancel = vi.fn();
		get('[data-testid="cancel-button"]').addEventListener('click', cancel);
		press(get('[data-testid="cancel-button"]'));
		expect(cancel).toHaveBeenCalledOnce();
		expect(sent).not.toHaveBeenCalled();
	});

	it('sends nothing when it ends somewhere else, and the next one is a normal one', () => {
		down(get('[type="submit"]'));
		get('#other').click();
		expect(order).toEqual([]);
		expect(document.activeElement).toBe(get('#link'));
		get('[type="submit"]').click();
		expect(sent).toHaveBeenCalledOnce();
	});
});

describe('the browser does what it always did', () => {
	it.each([
		['another button of the form', '#more', {}],
		['a button outside of the form', '#other', {}],
		['the right button of the mouse', '[type="submit"]', { button: 2 }]
	])('for %s', (_, button, more) => {
		expect(down(get(button), more).defaultPrevented).toBe(false);
	});

	it('when nothing in the form has the focus', () => {
		get('#link').blur();
		expect(down(get('[type="submit"]')).defaultPrevented).toBe(false);
	});

	it('for the keyboard', () => {
		get('[type="submit"]').focus();
		get('[type="submit"]').click();
		expect(sent).toHaveBeenCalledOnce();
	});

	it('after the end', () => {
		stop();
		expect(down(get('[type="submit"]')).defaultPrevented).toBe(false);
	});
});
