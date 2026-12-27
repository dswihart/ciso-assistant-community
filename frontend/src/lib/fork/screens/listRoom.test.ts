import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { endOfForm, listRoom, placeOf } from './listRoom';

describe('placeOf', () => {
	const room = { below: 300, above: 500, full: 200, least: 120 };

	it('leaves a list alone that ends before the buttons', () => {
		expect(placeOf(room)).toBeNull();
	});

	it('makes a long list shorter while there are enough lines', () => {
		expect(placeOf({ ...room, full: 420 })).toEqual({ side: 'below', height: 300 });
	});

	it('opens above the field when too few lines are left below', () => {
		expect(placeOf({ ...room, full: 420, below: 60 })).toEqual({ side: 'above', height: 420 });
		expect(placeOf({ ...room, full: 420, below: 60, above: 180 })).toEqual({
			side: 'above',
			height: 180
		});
	});

	it('takes the side with more room when none has enough, and is never higher than it', () => {
		expect(placeOf({ ...room, full: 420, below: 60, above: 40 })).toEqual({
			side: 'below',
			height: 60
		});
		expect(placeOf({ ...room, full: 420, below: -20, above: -5 })?.height).toBe(0);
	});

	it('does not need room for more lines than the list has', () => {
		expect(placeOf({ ...room, full: 44, below: 50, above: 500 })).toBeNull();
	});

	it('stays on its side while the page moves', () => {
		expect(placeOf({ ...room, full: 420 }, 'above')?.side).toBe('above');
		expect(placeOf({ ...room, full: 420, above: 60 }, 'above')?.side).toBe('below');
	});
});

/** jsdom has no layout, so each element says where it is: [top, bottom]. */
const at = (el: Element | null, top: number, bottom: number, left = 10, right = 380) =>
	(el!.getBoundingClientRect = () =>
		({ top, bottom, left, right, height: bottom - top, width: right - left }) as DOMRect);
const el = (id: string) => document.getElementById(id)!;

describe('an open list', () => {
	let stop: () => void = () => {};
	beforeEach(() => {
		document.body.innerHTML = `
			<form>
				<button id="first" type="submit">Search</button>
				<label id="label" for="owner">Owner</label>
				<div class="multiselect" id="field">
					<input id="owner" role="combobox" aria-expanded="true" aria-controls="list" />
					<ul class="options" id="list" style="max-height: 400px"><li id="line">A</li></ul>
				</div>
				<div id="bar"><button id="cancel" data-testid="cancel-button">Cancel</button>
				<button id="save" data-testid="save-button" type="submit">Save</button></div>
			</form>`;
		at(el('first'), 0, 40);
		at(el('label'), 476, 496);
		at(el('field'), 500, 540);
		at(el('line'), 546, 590);
		at(el('cancel'), 600, 640, 10, 190);
		at(el('save'), 600, 640, 200, 380);
		at(el('list'), 546, 946);
		Object.defineProperty(el('list'), 'scrollHeight', { value: 1000 });
	});
	afterEach(() => stop());

	it('knows where the buttons begin that come after the field', () => {
		expect(endOfForm(el('field'))).toBe(600);
		at(el('cancel'), 600, 640, 400, 500);
		at(el('save'), 600, 640, 500, 600);
		// Beside the field there is nothing to keep clear of.
		expect(endOfForm(el('field'))).toBe(Infinity);
	});

	it('counts a pinned bar from its own edge', () => {
		el('bar').className = 'sticky bottom-0';
		at(el('bar'), 580, 650);
		expect(endOfForm(el('field'))).toBe(580);
	});

	it('opens above the field and its name when "Save" is close, and lets go of it', () => {
		stop = listRoom(el('field'));
		const { style } = el('list');
		expect(style.top).toBe('auto');
		// From the lower edge of the field up to the name, and 4 pixels more.
		expect(style.bottom).toBe('68px');
		expect(parseFloat(style.maxHeight)).toBeLessThanOrEqual(476);
		stop();
		expect(style.bottom).toBe('');
		expect(style.maxHeight).toBe('');
	});

	it('is shorter when "Save" is further down', () => {
		at(el('save'), 800, 840, 200, 380);
		at(el('cancel'), 800, 840, 10, 190);
		el('list').style.maxHeight = '';
		const sizes = vi
			.spyOn(window, 'getComputedStyle')
			.mockReturnValue({ maxHeight: '400px', overflowY: 'visible' } as CSSStyleDeclaration);
		stop = listRoom(el('field'));
		sizes.mockRestore();
		expect(el('list').style.maxHeight).toBe('244px');
		expect(el('list').style.top).toBe('');
	});

	it('changes nothing in a form without such a button after the field', () => {
		el('bar').remove();
		stop = listRoom(el('field'));
		expect(el('list').style.top).toBe('');
		expect(el('list').style.bottom).toBe('');
	});
});
