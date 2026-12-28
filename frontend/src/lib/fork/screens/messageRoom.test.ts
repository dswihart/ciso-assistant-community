import { afterEach, expect, it, vi } from 'vitest';
import { endOfMessages, watchMessageRoom } from './messageRoom.js';

let stop = () => {};
afterEach(() => {
	stop();
	document.body.innerHTML = '';
});
const room = () => document.documentElement.style.getPropertyValue('--header-end');
/** The row with the button for the menu ends at this line of the window. */
const header = (bottom: number) => {
	document.body.innerHTML = '<div data-app-header></div>';
	document.body.firstElementChild!.getBoundingClientRect = () => ({ bottom }) as DOMRect;
};

it('keeps messages below the header, and gives the room back when it goes away', async () => {
	header(56);
	stop = watchMessageRoom();
	await vi.waitFor(() => expect(room()).toBe('56px'));
	header(88);
	await vi.waitFor(() => expect(room()).toBe('88px'));
	// In a short window it scrolls away with the page.
	header(-20);
	window.dispatchEvent(new Event('scroll'));
	await vi.waitFor(() => expect(room()).toBe('0px'));
	document.body.innerHTML = '<main></main>';
	await vi.waitFor(() => expect(room()).toBe('0px'));
	stop();
	expect(room()).toBe('');
});

it('knows how far down the messages at the top reach over a field, and none at the bottom', () => {
	const box = (html: string, place: object) => {
		document.body.insertAdjacentHTML('beforeend', html);
		const all = document.querySelectorAll('input, [data-testid="toast"]');
		all[all.length - 1].getBoundingClientRect = () => place as DOMRect;
		return all[all.length - 1];
	};
	const message = (y: string) =>
		`<ol data-sonner-toaster data-y-position="${y}"><li><div data-testid="toast"></div></li></ol>`;
	const field = box('<input>', { left: 20, right: 300 });
	expect(endOfMessages(field)).toBe(0);
	box(message('bottom'), { left: 16, right: 374, bottom: 700 });
	expect(endOfMessages(field)).toBe(0);
	box(message('top'), { left: 16, right: 374, bottom: 150 });
	box(message('top'), { left: 310, right: 374, bottom: 250 });
	expect(endOfMessages(field)).toBe(150);
});
