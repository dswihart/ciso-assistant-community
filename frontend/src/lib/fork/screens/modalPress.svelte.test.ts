import { fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import { get, writable, type Writable } from 'svelte/store';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Modal from '#lib/components/Modals/Modal.svelte';
import type { ModalSettings } from '#lib/components/Modals/stores.js';

// jsdom has no animations. The closing pop-up waits for the end of one.
vi.hoisted(() => {
	window.matchMedia ??= (() => ({
		matches: false,
		addEventListener: () => {},
		removeEventListener: () => {}
	})) as unknown as typeof window.matchMedia;
	Element.prototype.animate ??= (() => ({
		cancel: () => {},
		set onfinish(done: () => void) {
			queueMicrotask(done);
		}
	})) as unknown as typeof Element.prototype.animate;
});
// The generated translations are tens of MB.
vi.mock('#paraglide/messages.js', () => ({
	m: new Proxy({}, { get: (_, key) => () => String(key), has: () => true })
}));

// On a touch screen the browser sends mousedown, mouseup and click only after the finger is up, to
// whatever is there by then. A list that closes at the touch makes the pop-up shorter, and a tap on
// the title then ends beside it.
describe('a press beside a pop-up', () => {
	let modals: Writable<ModalSettings[]>;
	const beside = () => document.querySelector('.modal-transition') as HTMLElement;
	const title = () => screen.getByText('Select existing');
	const tap = async (start: Element, end: Element) => {
		await fireEvent.pointerDown(start);
		await fireEvent.pointerUp(start);
		await fireEvent.mouseDown(end);
		await fireEvent.mouseUp(end);
		await fireEvent.click(end);
	};

	beforeEach(async () => {
		modals = writable([]);
		render(Modal, {
			props: { transitions: false },
			context: new Map([['modalStore', { ...modals, close: () => modals.set([]) }]])
		});
		modals.set([{ type: 'alert', title: 'Select existing' }]);
		await tick();
	});

	it('closes it', async () => {
		await tap(beside(), beside());
		expect(get(modals)).toHaveLength(0);
	});

	it('closes it on the outermost layer too', async () => {
		await tap(screen.getByTestId('modal-backdrop'), screen.getByTestId('modal-backdrop'));
		expect(get(modals)).toHaveLength(0);
	});

	it('does not close it when the finger came down inside', async () => {
		await tap(title(), beside());
		expect(get(modals)).toHaveLength(1);
	});

	it('does not close it when it ends inside', async () => {
		await tap(beside(), title());
		expect(get(modals)).toHaveLength(1);
	});

	it('forgets a swipe that began beside it', async () => {
		await fireEvent.pointerDown(beside());
		await fireEvent.pointerCancel(beside());
		await tap(title(), beside());
		expect(get(modals)).toHaveLength(1);
	});
});

// Safari can hold the movement of a closing pop-up for seconds while the next page is drawn.
describe('a pop-up that closes', () => {
	const close = async (path: string) => {
		const modals = writable<ModalSettings[]>([]);
		const animate = vi.spyOn(Element.prototype, 'animate');
		render(Modal, {
			context: new Map([['modalStore', { ...modals, close: () => modals.set([]) }]])
		});
		history.replaceState({}, '', '/login');
		modals.set([{ type: 'alert', title: 'Code' }]);
		await tick();
		await new Promise((done) => setTimeout(done));
		animate.mockClear();
		history.replaceState({}, '', path);
		modals.set([]);
		await tick();
		await new Promise((done) => setTimeout(done));
		const moves = animate.mock.calls.some(([, time]) => Number((time as any).duration) > 0);
		animate.mockRestore();
		return moves;
	};

	it('moves away on its own page, and is gone at once when the page is another one', async () => {
		expect(await close('/login')).toBe(true);
		expect(await close('/analytics')).toBe(false);
		expect(document.querySelector('.modal-backdrop')).toBeNull();
	});
});
