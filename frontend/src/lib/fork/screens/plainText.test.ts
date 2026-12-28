import { readFileSync } from 'node:fs';
import { afterEach, expect, it } from 'vitest';
import { baseLocale, overwriteGetLocale } from '#paraglide/runtime.js';
import { safeTranslate } from '#lib/utils/i18n.js';
import { isFlat, plainText } from './plainText';

const speak = (locale: 'en' | 'fr') => overwriteGetLocale(() => locale);
afterEach(() => overwriteGetLocale(() => baseLocale));

it('writes out what a preset holds', () => {
	speak('fr');
	expect(plainText({ type: 'risk_assessment', count: 2 })).toBe('Analyse de risque: 2');
	expect(plainText({ name: 'Conformité', description: 'Pour tous / partout' })).toBe(
		'Nom: Conformité\nDescription: Pour tous / partout'
	);
	expect(plainText({ company_size: ['sme', 'large'], goal: 'iso27001-certification' })).toBe(
		'Taille de l’entreprise: PME, Grande entreprise\nObjectif: iso27001-certification'
	);
	expect(plainText({ enable: [], count: 0, done: false, note: '' })).toBe(
		`Activées: --\nNombre: 0\n${safeTranslate('done')}: Non\nnote: --`.replace(
			'note',
			safeTranslate('note')
		)
	);
	expect(plainText({})).toBe('--');
});

it('shows a text as before', () => {
	for (const text of ['Head office', 'name', 'a/b', 'A: b'])
		expect(plainText(text)).toBe(safeTranslate(text));
});

it('takes no record with a name, no list and nothing with deeper parts', () => {
	expect(isFlat({ region: ['fr', 'eu'] })).toBe(true);
	expect(isFlat({})).toBe(true);
	for (const value of [
		{ id: '1', str: 'Tier' },
		{ name: 'Tier', hexcolor: '#fff' },
		{ a: { b: 1 } },
		['a'],
		'a',
		3,
		null
	])
		expect(isFlat(value)).toBe(false);
	expect(plainText({ a: { b: 1 } })).toBe('[object Object]');
});

it('is used by the page of a record', () => {
	const page = readFileSync('src/lib/components/DetailView/DetailView.svelte', 'utf8');
	expect(page).toContain('{plainText(translation)}');
	expect(page).toContain('{plainText(val)}');
	expect(page).toMatch(/\{:else if isFlat\(value\)\}\s*\{plainText\(value\)\}/);
});

it('has a French name for a kind of findings', () => {
	speak('fr');
	expect(safeTranslate('threat_hunting')).toBe('Chasse aux menaces');
});
