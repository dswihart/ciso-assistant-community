import { readFileSync } from 'node:fs';
import { render, screen } from '@testing-library/svelte';
import MultiSelect from 'svelte-multiselect';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keepFocus } from './keepFocus';
import { placeKept, quietFocus } from './keepPlace';

vi.hoisted(() => {
	window.matchMedia ??= ((query: string) => ({
		matches: false,
		media: query,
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

const by = (id: string) => document.getElementById(id) as HTMLElement;
const settle = () => new Promise((done) => setTimeout(done));
const press = (el: Element, pointerType = 'mouse') => {
	const event = new MouseEvent('pointerdown', { bubbles: true });
	Object.defineProperty(event, 'pointerType', { value: pointerType });
	el.dispatchEvent(event);
};

const FORM = `<form id="form">
	<div class="multiselect"><div id="line"><input id="first" role="combobox" /></div></div>
	<input id="name" />
	<div class="folder-tree-select-folder" id="field">
		<div><button type="button" id="folder-tree-select-btn-folder">Domain</button><button type="button" id="clear">Clear</button></div>
		<div id="tree"><input id="search" /><button type="button" id="acme">Acme</button></div>
	</div>
	<div class="multiselect" id="owners"><ul><li><button type="button" id="x1">x</button></li><li><button type="button" id="x2">x</button></li><li><input id="owner" /></li></ul></div>
	<div id="extra"><input id="more" /></div>
	<button id="save">Save</button>
</form>`;

describe.each(['dialog', 'page'])('a form in a %s', (where) => {
	let stop: () => void;
	let opened: boolean;

	beforeEach(() => {
		document.body.innerHTML =
			where === 'page'
				? `<main>${FORM}</main>`
				: `<main></main><div class="modal-backdrop"><div role="dialog" id="dialog" tabindex="-1"><button id="close">Close</button>${FORM}</div></div>`;
		opened = false;
		by('first').addEventListener('focus', () => (opened = true));
		by('owner').addEventListener('focus', () => (opened = true));
		by('name').focus();
		stop = where === 'page' ? placeKept(by('form')).destroy : keepFocus(by('dialog'));
	});
	afterEach(() => {
		stop();
		window.dispatchEvent(new KeyboardEvent('keydown'));
		document.body.innerHTML = '';
	});

	it.each(['acme', 'search'])('the tree closes from %s: its button has the focus', async (id) => {
		by(id).focus();
		by('tree').remove();
		await settle();
		expect(document.activeElement).toBe(by('folder-tree-select-btn-folder'));
		expect(opened).toBe(false);
	});

	it('in Safari, where the pressed button has no focus, too', async () => {
		by('search').focus();
		press(by('acme'));
		if (where === 'dialog') by('dialog').focus();
		else by('search').blur();
		by('tree').remove();
		await settle();
		expect(document.activeElement).toBe(by('folder-tree-select-btn-folder'));
	});

	it('a value is removed: the next one has the focus, and at the end the field, with its list closed', async () => {
		by('x1').focus();
		by('x1').parentElement!.remove();
		await settle();
		expect(document.activeElement).toBe(by('x2'));
		by('x2').parentElement!.remove();
		await settle();
		expect(document.activeElement).toBe(by('owner'));
		expect(opened).toBe(false);
	});

	it('after a finger the field itself stays without the focus, so no keyboard comes up', async () => {
		by('x1').parentElement!.remove();
		press(by('x2'), 'touch');
		by('x2').focus();
		by('x2').parentElement!.remove();
		await settle();
		expect(document.activeElement).toBe(by('owner').parentElement);
	});

	it('a part of the form disappears: what follows has the focus', async () => {
		by('more').focus();
		by('extra').remove();
		await settle();
		expect(document.activeElement).toBe(by('save'));
	});

	it('moves nothing while the focus is somewhere, or was given up by a press on an empty part', async () => {
		by('acme').focus();
		by('name').focus();
		by('tree').remove();
		await settle();
		expect(document.activeElement).toBe(by('name'));

		press(by('form'));
		by('name').blur();
		by('name').remove();
		await settle();
		expect(document.activeElement).toBe(document.body);
	});
});

it('a dialog whose content is replaced starts again at its first field', async () => {
	document.body.innerHTML =
		'<div role="dialog" id="dialog"><button id="close">Close</button><p id="step"><button id="next">Next</button></p></div>';
	by('next').focus();
	const stop = keepFocus(by('dialog'));
	by('step').outerHTML = '<p><input id="field" /></p>';
	await settle();
	expect(document.activeElement).toBe(by('field'));
	stop();
});

describe('a real select field', () => {
	it('gets the focus without opening its list, and still opens it for a key', async () => {
		render(MultiSelect, { props: { options: ['One', 'Two'] } });
		const field = screen.getByRole('combobox');
		quietFocus(field);
		await settle();
		expect(document.activeElement).toBe(field);
		expect(field.getAttribute('aria-expanded')).toBe('false');

		field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
		await settle();
		expect(field.getAttribute('aria-expanded')).toBe('true');
	});
});

it('the trees of upstream still have the marks that are looked for', () => {
	for (const [file, kind] of [
		['FolderTreeSelect', 'folder-tree'],
		['TreeSelect/TreeSelect', 'tree']
	]) {
		const text = readFileSync(`src/lib/components/Forms/${file}.svelte`, 'utf8');
		expect(text).toContain(`selectorClass = \`${kind}-select-`);
		expect(text).toContain(`id="${kind}-select-btn-{field}"`);
	}
});
