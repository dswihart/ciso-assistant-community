import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { goToError } from './errorInSight';
import { liftAboveBar, lowestLine, watchSaveBar } from './saveBar';

const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
const at = (element: Element, top: number, height: number) =>
	vi
		.spyOn(element, 'getBoundingClientRect')
		.mockReturnValue({ top, bottom: top + height, height } as DOMRect);
const get = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

const scrollBy = vi.fn();
const scrollIntoView = vi.fn();
let bar: HTMLElement;
let field: HTMLInputElement;

beforeEach(() => {
	vi.stubGlobal('innerHeight', 800);
	vi.stubGlobal('matchMedia', () => ({
		matches: false,
		addEventListener() {},
		removeEventListener() {}
	}));
	Element.prototype.scrollBy = scrollBy;
	Element.prototype.scrollIntoView = scrollIntoView;
	document.body.innerHTML = `<header data-app-header style="position: sticky"></header>
		<main><form>
			<p>Enter a link.</p><input id="link" /><div class="multiselect"><input id="list" /></div>
			<div class="sticky bottom-0" style="position: sticky"><button>Save</button></div>
		</form></main>`;
	bar = get('.bottom-0');
	field = get('#link');
	at(get('header'), 0, 84);
	at(bar, 743, 57);
	at(get('p'), 720, 16);
	at(field, 741, 35);
	vi.clearAllMocks();
});
afterEach(() => vi.unstubAllGlobals());

describe('a field behind the bar with Save', () => {
	it('comes above it', () => {
		liftAboveBar(field);
		expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 41, behavior: 'instant' });
	});

	it('is a list of which the whole box counts', () => {
		at(get('.multiselect'), 700, 60);
		at(get('#list'), 705, 20);
		liftAboveBar(get('#list'));
		expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 25, behavior: 'instant' });
	});

	it('is a list with so many values that only its input counts', () => {
		at(get('.multiselect'), -400, 1200);
		at(get('#list'), 760, 30);
		liftAboveBar(get('#list'));
		expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 55, behavior: 'instant' });
	});

	it('keeps its upper edge in sight when it is higher than the room', () => {
		at(field, 200, 900);
		liftAboveBar(field);
		expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 108, behavior: 'instant' });
	});

	it.each([
		['above the bar', () => at(field, 700, 35)],
		['below the window', () => at(field, 900, 35)],
		['with a bar at the end of the form', () => (bar.style.position = 'static')],
		['with a bar that is not drawn', () => at(bar, 0, 0)]
	])('stays where it is %s', (_, change) => {
		change();
		liftAboveBar(field);
		expect(scrollBy).not.toHaveBeenCalled();
	});

	it('has nothing to do with the bar of the page when it stands in a dialog', () => {
		document.body.insertAdjacentHTML('afterbegin', '<div class="modal-backdrop"><input /></div>');
		const inside = get('.modal-backdrop input');
		at(inside, 741, 35);
		liftAboveBar(inside);
		liftAboveBar(get('.sticky button'));
		expect(scrollBy).not.toHaveBeenCalled();
		expect(lowestLine(inside)).toBe(800);
		expect(lowestLine(field)).toBe(743);
	});

	it('moves with the box that scrolls, not with the page behind it', () => {
		const dialog = document.createElement('div');
		dialog.className = 'modal-backdrop';
		dialog.style.overflowY = 'auto';
		dialog.append(get('form'));
		document.body.append(dialog);
		vi.spyOn(dialog, 'scrollHeight', 'get').mockReturnValue(2000);
		liftAboveBar(field);
		expect(scrollBy.mock.contexts[0]).toBe(dialog);
	});
});

describe('the focus', () => {
	let stop: () => void;
	beforeEach(() => (stop = watchSaveBar()));
	afterEach(() => stop());

	it('does not stay behind the bar', async () => {
		field.focus();
		await frame();
		expect(scrollBy).toHaveBeenCalledOnce();
	});

	it('is waited for when the browser scrolls to it a little later', async () => {
		at(field, 900, 35);
		field.focus();
		await frame();
		at(field, 765, 35);
		await frame();
		await frame();
		expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 65, behavior: 'instant' });
	});

	// Safari tells the focus of a date only this way.
	it('is noticed without "focusin"', async () => {
		document.addEventListener('focusin', (event) => event.stopPropagation(), {
			capture: true,
			once: true
		});
		field.focus();
		await frame();
		expect(scrollBy).toHaveBeenCalledOnce();
	});

	it('moves the page only when the button of the mouse is up again', async () => {
		field.dispatchEvent(new Event('pointerdown', { bubbles: true }));
		field.focus();
		await frame();
		expect(scrollBy).not.toHaveBeenCalled();
		field.dispatchEvent(new Event('pointerup', { bubbles: true }));
		await frame();
		expect(scrollBy).toHaveBeenCalledOnce();
	});

	it('leaves the page alone when a click changes nothing', async () => {
		field.focus({ preventScroll: true });
		await frame();
		scrollBy.mockClear();
		field.dispatchEvent(new Event('pointerdown', { bubbles: true }));
		field.dispatchEvent(new Event('pointerup', { bubbles: true }));
		await frame();
		expect(scrollBy).not.toHaveBeenCalled();
	});

	it('goes to an error behind the bar in one movement', async () => {
		goToError(get('p'), field);
		await frame();
		expect(document.activeElement).toBe(field);
		expect(scrollIntoView).toHaveBeenCalledOnce();
		expect(scrollBy).not.toHaveBeenCalled();
	});
});

// The bars have no mark of their own. When upstream changes these classes, nothing here would find them.
it.each([
	['lib/components/Forms/ModelForm.svelte', /"[^"]*\bsticky bottom-0\b[^"]*"/],
	['routes/(app)/(internal)/risk-scenarios/[id=uuid]/edit/+page.svelte', /\bsticky bottom-0\b/],
	[
		'routes/(app)/(third-party)/requirement-assessments/[id=uuid]/edit/+page.svelte',
		/\bsticky bottom-0\b/
	],
	['routes/(app)/(internal)/dora-incident-reports/DoraReportForm.svelte', /"sticky bottom-0\b/],
	['routes/(app)/(internal)/portal-editor/[id]/+page.svelte', /"fixed inset-x-0 bottom-0\b/],
	[
		'routes/(app)/(internal)/experimental/data-import/+page.svelte',
		/"card [^"]*\bsticky bottom-3\b/
	]
])('the bar of %s is found', (file, mark) => {
	expect(readFileSync(`src/${file}`, 'utf8')).toMatch(mark);
});
