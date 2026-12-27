import { fireEvent, render, screen } from '@testing-library/svelte';
import { flushSync, tick } from 'svelte';
import { writable } from 'svelte/store';
import MultiSelect from 'svelte-multiselect';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Modal from '#lib/components/Modals/Modal.svelte';
import type { ModalSettings } from '#lib/components/Modals/stores.js';
import { keepFocus } from './keepFocus';

vi.hoisted(() => {
	window.matchMedia ??= ((query: string) => ({
		matches: false,
		media: query,
		addEventListener: () => {},
		removeEventListener: () => {}
	})) as unknown as typeof window.matchMedia;
	// jsdom has no animations. The closing dialog waits for the end of one.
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

// The select field gives its input a focus() of its own, which looks whether the list is open and
// opens it. Called from an effect, that made the effect depend on the list: each time the list
// closed, the dialog let go of the focus and took it again, and the list was open again.
describe('a dialog whose first field opens a list when it gets the focus', () => {
	let opener: HTMLButtonElement;

	beforeEach(() => {
		opener = document.body.appendChild(document.createElement('button'));
		opener.focus();
	});
	afterEach(() => {
		opener.remove();
		window.dispatchEvent(new KeyboardEvent('keydown'));
	});

	it('is entered once, whatever the field does with its state', () => {
		const dialog = document.body.appendChild(document.createElement('div'));
		dialog.innerHTML = '<input />';
		const field = dialog.firstElementChild as HTMLInputElement;
		const list = $state({ open: false });
		let entered = 0;
		field.focus = () => {
			entered++;
			HTMLElement.prototype.focus.call(field);
			if (!list.open) list.open = true;
		};
		const close = $effect.root(() => {
			$effect(() => keepFocus(dialog));
		});
		flushSync();
		expect(list.open).toBe(true);
		expect(document.activeElement).toBe(field);

		list.open = false;
		flushSync();
		expect(list.open).toBe(false);
		expect(entered).toBe(1);

		close();
		expect(document.activeElement).toBe(opener);
		dialog.remove();
	});

	describe('from the modal store', () => {
		const settle = async () => {
			await new Promise((done) => setTimeout(done));
			await tick();
		};
		const expanded = () => screen.getByRole('combobox').getAttribute('aria-expanded');

		let modals: ReturnType<typeof writable<ModalSettings[]>>;

		beforeEach(async () => {
			modals = writable([]);
			render(Modal, {
				props: { transitions: false },
				context: new Map([['modalStore', modals]])
			});
			const component = { ref: MultiSelect, props: { options: ['One', 'Two'] } };
			// In a browser the dialog is there before the click gets to the window.
			opener.onclick = () => {
				modals.set([{ type: 'component', title: 'Select existing', component }]);
				flushSync();
			};
			await fireEvent.click(opener);
			await settle();
		});

		it('starts in the field with the list open, also when a click opened the dialog', () => {
			expect(document.activeElement).toBe(screen.getByRole('combobox'));
			expect(expanded()).toBe('true');
		});

		it('lets the list close, and open again', async () => {
			await fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Escape' });
			await settle();
			expect(expanded()).toBe('false');
			expect(screen.getByRole('dialog')).toBeTruthy();

			screen.getByRole('combobox').focus();
			await settle();
			expect(expanded()).toBe('true');
		});

		it('goes on to the next dialog in the queue, and then back', async () => {
			const change = (how: (queue: ModalSettings[]) => unknown) => {
				modals.update((queue) => (how(queue), queue));
				return settle();
			};
			await change((queue) => queue.push({ type: 'prompt', title: 'Second', value: '' }));
			expect(document.activeElement).toBe(screen.getByRole('combobox'));
			await change((queue) => queue.shift());
			expect(screen.getByRole('dialog', { name: 'Second' })).toContainElement(
				document.activeElement as HTMLElement
			);
			await change((queue) => queue.shift());
			expect(document.activeElement).toBe(opener);
		});

		it('gives the focus back when it closes', async () => {
			modals.set([]);
			await settle();
			expect(document.activeElement).toBe(opener);
		});

		it('gives it back also when the menu with the button closes, or the content takes it first', async () => {
			modals.set([]);
			await settle();
			const box = document.body.appendChild(document.createElement('div'));
			box.innerHTML = '<button>Change</button><div><button>Status</button></div>';
			const [menu, entry] = box.querySelectorAll('button');
			const component = {
				ref: (anchor: Element) => {
					const input = document.createElement('input');
					anchor.before(input);
					$effect(() => input.focus());
				}
			} as unknown as ModalSettings['component'];
			const openAndClose = async (from: HTMLElement) => {
				from.focus();
				modals.set([{ type: 'component', title: 'Status', component }]);
				if (from === entry) entry.parentElement!.remove();
				await settle();
				expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement);
				modals.set([]);
				await settle();
			};
			await openAndClose(menu);
			expect(document.activeElement).toBe(menu);
			menu.blur();
			await openAndClose(entry);
			expect(document.activeElement).toBe(menu);
			box.remove();
		});
	});
});
