import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { goToError } from './errorInSight';
import { keepInSight, lowestLine, watchSaveBar } from './saveBar';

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
		keepInSight(field);
		expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 41, behavior: 'instant' });
	});

	it('is a list of which the whole box counts', () => {
		at(get('.multiselect'), 700, 60);
		at(get('#list'), 705, 20);
		keepInSight(get('#list'));
		expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 25, behavior: 'instant' });
	});

	it('is a list with so many values that only its input counts', () => {
		at(get('.multiselect'), -400, 1200);
		at(get('#list'), 760, 30);
		keepInSight(get('#list'));
		expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 55, behavior: 'instant' });
	});

	it('keeps its upper edge in sight when it is higher than the room', () => {
		at(field, 200, 900);
		keepInSight(field);
		expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 108, behavior: 'instant' });
	});

	it.each([
		['above the bar', () => at(field, 700, 35)],
		['below the window', () => at(field, 900, 35)],
		['with a bar at the end of the form', () => (bar.style.position = 'static')],
		['with a bar that is not drawn', () => at(bar, 0, 0)]
	])('stays where it is %s', (_, change) => {
		change();
		keepInSight(field);
		expect(scrollBy).not.toHaveBeenCalled();
	});

	it('has nothing to do with the bar of the page when it stands in a dialog', () => {
		document.body.insertAdjacentHTML('afterbegin', '<div class="modal-backdrop"><input /></div>');
		const inside = get('.modal-backdrop input');
		at(inside, 741, 35);
		keepInSight(inside);
		keepInSight(get('.sticky button'));
		expect(scrollBy).not.toHaveBeenCalled();
		expect(lowestLine(inside)).toBe(800);
		expect(lowestLine(field)).toBe(743);
	});

	it('comes above it also when the bar comes up a little too, and then no further', () => {
		scrollBy.mockImplementationOnce(() => (at(field, 700, 35), at(bar, 730, 57)));
		keepInSight(field);
		expect(scrollBy.mock.calls.map(([to]) => to.top)).toEqual([41, 13]);
		scrollBy.mockClear();
		// It moves with the page: more of that does not help.
		scrollBy.mockImplementationOnce(() => (at(field, 687, 35), at(bar, 717, 57)));
		keepInSight(field);
		expect(scrollBy).toHaveBeenCalledOnce();
	});

	it('has nothing to do with the bar of a table beside it', () => {
		const beside = (element: Element, left: number, top: number, height: number) =>
			at(element, top, height).mockReturnValue(new DOMRect(left, top, 400, height));
		beside(field, 0, 400, 35);
		beside(bar, 500, 250, 50);
		keepInSight(field);
		expect(scrollBy).not.toHaveBeenCalled();
		expect(lowestLine(field)).toBe(800);
		beside(bar, 300, 420, 50);
		keepInSight(field);
		expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 23, behavior: 'instant' });
	});

	it('moves with the box that scrolls, not with the page behind it', () => {
		const dialog = document.createElement('div');
		dialog.className = 'modal-backdrop';
		dialog.style.overflowY = 'auto';
		dialog.append(get('form'));
		document.body.append(dialog);
		vi.spyOn(dialog, 'scrollHeight', 'get').mockReturnValue(2000);
		keepInSight(field);
		expect(scrollBy.mock.contexts[0]).toBe(dialog);
	});
});

describe('a field at the lower edge of the window', () => {
	beforeEach(() => bar.remove());

	it('comes in whole', () => {
		at(get('.multiselect'), 769, 39);
		at(get('#list'), 775, 20);
		keepInSight(get('#list'));
		expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 16, behavior: 'instant' });
	});

	it.each([
		['when it fills the room', () => at(field, 200, 900)],
		['when it is pinned', () => (field.style.position = 'fixed')],
		[
			'when it fills the room above a table further down',
			() => {
				get('form').append(bar);
				at(bar, 1500, 50);
				at(field, 200, 900);
			}
		]
	])('stays where it is %s', (_, change) => {
		at(field, 780, 35);
		change();
		keepInSight(field);
		expect(scrollBy).not.toHaveBeenCalled();
	});
});

describe('a field under the header', () => {
	it('comes below it', () => {
		at(field, 40, 35);
		keepInSight(field);
		expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: -52, behavior: 'instant' });
	});

	it('is a list of which the whole box counts', () => {
		at(get('.multiselect'), 70, 50);
		at(get('#list'), 90, 20);
		keepInSight(get('#list'));
		expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: -22, behavior: 'instant' });
	});

	it('comes down also on a page without such a bar', () => {
		bar.remove();
		at(field, 40, 35);
		keepInSight(field);
		expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: -52, behavior: 'instant' });
	});

	it.each([
		['below the header', () => at(field, 84, 35)],
		['above the window', () => at(field, -60, 35)],
		['when it fills the room', () => at(field, -100, 780)],
		['with a header that moves with the page', () => (get('header').style.position = 'static')],
		['in a row that is pinned itself', () => (get('form').style.cssText = 'position: fixed')],
		['in a pinned row', () => (get('form').style.cssText = 'position: sticky; top: 0')]
	])('stays where it is %s', (_, change) => {
		at(field, 40, 35);
		change();
		keepInSight(field);
		expect(scrollBy).not.toHaveBeenCalled();
	});

	it('moves with the page, not with a table that can scroll by a pixel', () => {
		get('form').style.overflowY = 'auto';
		vi.spyOn(get('form'), 'scrollHeight', 'get').mockReturnValue(1);
		at(field, 40, 35);
		keepInSight(field);
		expect(scrollBy.mock.contexts[0]).toBe(document.documentElement);
	});

	it('comes down in a column that is pinned to the side', () => {
		get('form').style.cssText = 'position: sticky; right: 0';
		at(field, 40, 35);
		keepInSight(field);
		expect(scrollBy).toHaveBeenCalledOnce();
	});

	it('comes down in a row that is pinned to the box of its table', () => {
		field.style.cssText = 'position: sticky; top: 0';
		get('form').style.overflowY = 'auto';
		at(field, 40, 35);
		keepInSight(field);
		expect(scrollBy).toHaveBeenCalledOnce();
	});

	it('comes down with the row of page numbers that is still close to it', () => {
		at(field, 0, 20);
		at(bar, 50, 50);
		keepInSight(field);
		expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: -92, behavior: 'instant' });
	});

	it('is, in a dialog, above the edge of the box that scrolls', () => {
		const dialog = document.createElement('div');
		dialog.className = 'modal-backdrop';
		dialog.style.overflowY = 'auto';
		dialog.append(get('form'));
		document.body.append(dialog);
		vi.spyOn(dialog, 'scrollHeight', 'get').mockReturnValue(2000);
		dialog.scrollTop = 300;
		at(field, -8, 35);
		keepInSight(field);
		expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: -16, behavior: 'instant' });
		expect(scrollBy.mock.contexts[0]).toBe(dialog);
		at(dialog, 120, 600);
		at(field, 100, 35);
		keepInSight(field);
		expect(scrollBy).toHaveBeenLastCalledWith({ top: -28, behavior: 'instant' });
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

	it('does not stay under the header, also when the browser scrolls a little later', async () => {
		at(field, -400, 35);
		field.focus();
		await frame();
		at(field, 0, 35);
		await frame();
		await frame();
		expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: -92, behavior: 'instant' });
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

it('the page numbers of a table in a form are not pinned over its save buttons', () => {
	const css = readFileSync('src/lib/fork/screens/access.css', 'utf8');
	const mark = "form:has([data-testid='save-button']) footer.sticky.bottom-0";
	expect(css.split(mark)[1]).toMatch(/^ \{\s*position: static;/);
	expect(readFileSync('src/lib/components/ModelTable/ModelTable.svelte', 'utf8')).toMatch(
		/<footer\s+class="[^"]*\bsticky compact:static bottom-0\b/
	);
});

// The bars have no mark of their own. When upstream changes these classes, nothing here would find them.
it.each([
	['lib/components/ModelTable/ModelTable.svelte', /"[^"]*\bsticky compact:static bottom-0\b[^"]*"/],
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
		/"card [^"]*\bsticky bottom-\[max\(0\.75rem,/
	]
])('the bar of %s is found', (file, mark) => {
	expect(readFileSync(`src/${file}`, 'utf8')).toMatch(mark);
});
