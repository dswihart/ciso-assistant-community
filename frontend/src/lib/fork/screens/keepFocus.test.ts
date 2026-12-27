import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { keepFocus } from './keepFocus';

const $ = (id: string) => document.getElementById(id) as HTMLElement;
const tab = (shiftKey = false) => {
	const event = new KeyboardEvent('keydown', {
		key: 'Tab',
		shiftKey,
		bubbles: true,
		cancelable: true
	});
	(document.activeElement ?? document.body).dispatchEvent(event);
	return event;
};

describe('keepFocus', () => {
	let close: () => void;

	beforeEach(() => {
		document.body.innerHTML = `
			<main id="page"><ul><li><button id="opener">Delete</button></li><li><button id="next">Delete</button></li></ul></main>
			<div aria-live="polite" id="news"></div>
			<div role="dialog" id="dialog"><button id="x">Close</button><input id="name" /><button id="save">Save</button></div>`;
		$('opener').focus();
		close = keepFocus($('dialog'));
	});
	afterEach(() => {
		close();
		// Any key ends the wait for a page that is still changing.
		window.dispatchEvent(new KeyboardEvent('keydown'));
	});

	it('starts at the first field', () => {
		expect(document.activeElement).toBe($('name'));
	});

	it('goes around at both ends', () => {
		$('save').focus();
		expect(tab().defaultPrevented).toBe(true);
		expect(document.activeElement).toBe($('x'));
		tab(true);
		expect(document.activeElement).toBe($('save'));
	});

	it('goes on from the last place when a field has dropped the focus', () => {
		// The select field does this: it stops the key and loses the focus while its list closes.
		$('name').addEventListener('keydown', (event) => event.stopPropagation());
		$('name').blur();
		tab(true);
		expect(document.activeElement).toBe($('x'));
	});

	it('locks the page behind it, but not the messages', () => {
		expect($('page').hasAttribute('inert')).toBe(true);
		expect($('news').hasAttribute('inert')).toBe(false);
		close();
		expect($('page').hasAttribute('inert')).toBe(false);
	});

	it('gives the focus back', () => {
		close();
		expect(document.activeElement).toBe($('opener'));
	});

	it('goes to the row that stands there now when the opener is gone', () => {
		$('opener').closest('li')!.remove();
		close();
		expect($('page').contains(document.activeElement)).toBe(true);
	});

	it('goes to the surroundings of the opener when that is disabled now', () => {
		const opener = $('opener') as HTMLButtonElement;
		opener.disabled = true;
		close();
		expect(document.activeElement).toBe(opener.parentElement);
	});

	it('confirms nothing by accident: without a field the dialog itself has the focus', () => {
		close();
		$('name').remove();
		$('opener').focus();
		close = keepFocus($('dialog'));
		expect(document.activeElement).toBe($('dialog'));
	});

	describe('gives the focus back when it was gone from the page at the start', () => {
		const start = (how: () => void) => {
			close();
			$('next').focus();
			how();
			close = keepFocus($('dialog'));
			close();
		};
		const press = (id: string) =>
			$(id).dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));

		it('the content of the dialog has taken it', () => {
			$('dialog').className = 'modal-backdrop';
			start(() => $('name').focus());
			expect(document.activeElement).toBe($('next'));
		});

		it('the button is disabled while the dialog loads', () => {
			const button = $('next') as HTMLButtonElement;
			close();
			button.focus();
			// jsdom keeps the focus on a disabled button, a browser does not.
			button.blur();
			button.disabled = true;
			close = keepFocus($('dialog'));
			button.disabled = false;
			close();
			expect(document.activeElement).toBe(button);
		});

		it('the menu with the button has closed: to the button that opens the menu', () => {
			close();
			$('page').insertAdjacentHTML(
				'beforeend',
				'<div><button id="menu">Change</button><div id="list"><button id="entry">Status</button></div></div>'
			);
			start(() => {
				$('entry').focus();
				$('list').remove();
			});
			expect(document.activeElement).toBe($('menu'));
		});

		it('but not to an older place after a click that moved no focus', () => {
			start(() => {
				$('next').blur();
				press('page');
			});
			expect(document.activeElement).not.toBe($('next'));
		});

		it('also after a second click on the button that has the focus already', () => {
			start(() => {
				press('next');
				$('next').blur();
			});
			expect(document.activeElement).toBe($('next'));
		});
	});
});
