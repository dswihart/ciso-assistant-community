import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { countryName, countryOptions, isCountryField } from './countryNames';

it('names a country in the language of the person', () => {
	expect(countryName('GB', 'en')).toBe('United Kingdom');
	expect(countryName('DE', 'fr')).toBe('Allemagne');
});

it('shows what it does not know as it is', () => {
	expect(countryName('not a code', 'fr')).toBe('not a code');
});

it('sorts the choices by the translated name and keeps their value', () => {
	const options = [
		{ label: 'Germany', value: 'DE' },
		{ label: 'Spain', value: 'ES' },
		{ label: 'United States of America', value: 'US' },
		{ label: 'Somewhere else', value: 'other place' }
	];
	expect(countryOptions(options, 'fr')).toEqual([
		{ label: 'Allemagne', value: 'DE' },
		{ label: 'Espagne', value: 'ES' },
		{ label: 'États-Unis', value: 'US' },
		{ label: 'Somewhere else', value: 'other place' }
	]);
	expect(countryOptions(undefined, 'fr')).toEqual([]);
});

it('knows every country field of the forms, and each form translates its choices', () => {
	const folder = 'src/lib/components/Forms/ModelForm/';
	const found = readdirSync(folder).flatMap((file) =>
		[
			...readFileSync(folder + file, 'utf8').matchAll(/field="(\w*country)"\s+options=\{(\w+)/g)
		].map(([, field, options]) => ({ file, field, options }))
	);
	expect(found.map(({ file }) => file).sort()).toEqual([
		'ContractForm.svelte',
		'DataContractorForm.svelte',
		'DataTransferForm.svelte',
		'EntityForm.svelte'
	]);
	for (const { file, field, options } of found) {
		expect(isCountryField(field), field).toBe(true);
		expect(options, file).toBe('countryOptions');
	}
	expect(isCountryField('county')).toBe(false);
});
