import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { baseLocale, overwriteGetLocale } from '#paraglide/runtime.js';
import { clearOfButton } from './jumpBox';
import { averageWords, statusWord, treeError } from './domainTreeWords';

const read = (path: string): string => readFileSync(`src/${path}`, 'utf8');
afterEach(() => overwriteGetLocale(() => baseLocale));

describe('the compliance tree of the domains', () => {
	it('has French words', () => {
		overwriteGetLocale(() => 'fr');
		expect(averageWords('pooled').label).toBe('Toutes les exigences réunies');
		expect(statusWord('in_progress')).toBe('en cours');
		expect(statusWord(null)).toBe('sans statut');
		expect(treeError('The domain tree could not be loaded (502).')).toBe(
			'L’arbre des domaines n’a pas pu être chargé (502).'
		);
		expect(treeError('Invalid framework or campaign.')).toBe('Cette demande n’est pas valide.');
	});

	it('keeps its English words', () => {
		expect(averageWords('audits').label).toBe('Mean of audits');
		expect(statusWord('in_progress')).toBe('in progress');
		for (const text of [
			'The domain tree could not be loaded (502).',
			'Invalid framework or campaign.'
		])
			expect(treeError(text)).toBe(text);
	});
});

it('the curve of losses gives its axes a type that the chart library knows', () => {
	const chart = read('lib/components/Chart/LossExceedanceCurve.svelte');
	expect(chart).not.toMatch(/type: [xy]AxisScale,/);
	expect(chart.match(/type: [xy]AxisScale === 'log' \? 'log' : 'value',/g)).toHaveLength(2);
});

describe('the box to jump to an item', () => {
	const css = read('lib/fork/screens/jumpBox.css').replace(/\s+/g, ' ');
	const pages = ['applied-controls/flash-mode', 'compliance-assessments/[id=uuid]/flash-mode'].map(
		(page) => read(`routes/(app)/(internal)/${page}/+page.svelte`)
	);

	it('stands inside a low window, and a higher one scrolls', () => {
		expect(read('lib/fork/screens/access.css')).toContain("@import './jumpBox.css';");
		expect(css).toContain('@media screen and (height < 37.5rem)');
		expect(css.match(/position: fixed; .*?max-height: calc\(100dvh - 1rem\);/g)).toHaveLength(2);
	});

	it('is found on both pages', () => {
		for (const page of pages) {
			expect(page).toContain('id="jumpInput"');
			expect(page).toContain('<div class="relative">');
			expect(page).toContain('use:clearOfButton');
			expect(page).toMatch(/class="(flash-header|flex justify-between items-center)"/);
		}
	});

	/** How far the page scrolls. The window is 568px high, with 8px below the box, and the button 60px. */
	const scrolled = (top: number, button: number, position = 'fixed', height = 568) => {
		vi.stubGlobal('innerHeight', height);
		const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
		document.body.innerHTML = `<div><button></button><div style="position: ${position}"></div></div>`;
		const [opener, box] = [...document.body.firstElementChild!.children] as HTMLElement[];
		const rect = (y: number, height: number) => () => new DOMRect(16, y, 200, height);
		opener.getBoundingClientRect = rect(button, 60);
		box.getBoundingClientRect = () => {
			const most = box.style.maxHeight.match(/100dvh - (\d+)px/)?.[1];
			const from = most ? Math.max(top, +most - 8) : top;
			return rect(from, height - 8 - from)();
		};
		clearOfButton(box);
		vi.unstubAllGlobals();
		const by = scrollBy.mock.calls.map(([to]) => (to as ScrollToOptions).top);
		scrollBy.mockRestore();
		return by;
	};

	it('leaves the button free that opened it', () => {
		expect(scrolled(231, 254)).toEqual([95]);
		expect(scrolled(231, 100)).toEqual([]);
		expect(scrolled(231, 254, 'absolute')).toEqual([]);
		// A box as high as the window becomes lower: 60px for the button and 12px on each side of it.
		expect(scrolled(20, 254)).toEqual([242]);
		expect(scrolled(20, 130, 'fixed', 320)).toEqual([118]);
		// No room for both.
		expect(scrolled(8, 100, 'fixed', 200)).toEqual([]);
	});
});

it('the button beside the field of the controls stays inside the form of a stakeholder', () => {
	const form = read('lib/components/Forms/ModelForm/StakeholderForm.svelte');
	expect(form).toMatch(/<div class="w-full min-w-0">\s*<AutocompleteSelect\s+multiple/);
	expect(form).toMatch(/<div class="flex items-end shrink-0">\s*<button/);
});

describe('a message on the screen', () => {
	it('stays longer when it is a warning, which gives a reason', () => {
		expect(read('routes/+layout.svelte')).toContain(
			"if (flash.type === 'warning') toastOptions.timeout = TIME_TO_READ;"
		);
	});

	it('has the whole width for its words with large text', () => {
		const css = read('lib/fork/screens/access.css').replace(/\s+/g, ' ');
		expect(css).toMatch(/\[data-text='large'\] \[data-testid='toast'\] \{ flex-wrap: wrap;/);
		expect(read('lib/components/Toast/ToastCard.svelte')).toContain('data-testid="toast"');
	});
});

it('the amounts of a control take cents', () => {
	const form = read('lib/components/Forms/ModelForm/AppliedControlPolicyForm.svelte');
	for (const part of ['build', 'run'])
		expect(form).toMatch(new RegExp(`field="cost\\.${part}\\.fixed_cost"[^/]*step="any"`));
});
