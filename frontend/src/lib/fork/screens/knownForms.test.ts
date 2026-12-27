import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { baseLocale, overwriteGetLocale } from '#paraglide/runtime.js';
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
			expect(page).toMatch(/class="(flash-header|flex justify-between items-center)"/);
		}
	});
});
