import { afterEach, describe, expect, it } from 'vitest';
import { baseLocale, overwriteGetLocale } from '#paraglide/runtime.js';
import { generateFeed } from '../../../routes/(app)/(internal)/experimental/domain-tree/data';
import { batchError, batchType } from './batchWords';
import { sampleInOwnWords } from './sampleWords';

const speak = (locale: 'en' | 'fr' | 'de') => overwriteGetLocale(() => locale);
afterEach(() => overwriteGetLocale(() => baseLocale));

describe('the answers after many records were created at once', () => {
	const known = [
		['Empty asset name', 'Cette ligne ne contient pas de nom.'],
		['Empty feared event name', 'Cette ligne ne contient pas de nom.'],
		['Please enter at least one assets', 'Saisissez au moins un nom.'],
		['Folder not found', 'Ce domaine est introuvable.'],
		['EBIOS RM Study not found', 'Cette étude EBIOS RM est introuvable.'],
		[
			'You do not have permission to add assets here',
			'Vous n’avez pas le droit d’ajouter des actifs ici.'
		],
		['permissionDenied', 'Permission refusée'],
		['Failed to create feared_events', 'La création a échoué.'],
		['An error occurred while creating entities', 'La création a échoué.']
	];
	it.each(known)('%s', (english, french) => {
		speak('fr');
		expect(batchError(english)).toBe(french);
		speak('en');
		if (english !== 'permissionDenied') expect(batchError(english)).toBe(english);
	});

	it('leaves the text of the server where a language has none', () => {
		speak('de');
		expect(batchError('Empty asset name')).toBe('Empty asset name');
	});

	it('names the refused field, and keeps a reason that is not known here', () => {
		speak('fr');
		expect(batchError({ name: ['Trop long.'], non_field_errors: ['Déjà là.'] })).toBe(
			'Nom: Trop long. Déjà là.'
		);
		expect(batchError(undefined)).toBe('Une erreur s’est produite');
	});

	it('names the type of an asset', () => {
		expect(batchType('Primary')).toBe('Primary');
		expect(batchType('Support')).toBe('Support');
		speak('fr');
		expect(batchType('Primary')).toBe('Primaire');
	});
});

describe('the invented organisation in the compliance tree', () => {
	const sizes = ['small', 'medium', 'large'] as const;
	it('keeps its English names', () => {
		for (const size of sizes)
			expect(sampleInOwnWords(generateFeed(7, size))).toEqual(generateFeed(7, size));
	});

	it('has French names, and the same numbers', () => {
		speak('fr');
		for (const size of sizes) {
			const [before, after] = [generateFeed(7, size), sampleInOwnWords(generateFeed(7, size))];
			expect(after.counts).toEqual(before.counts);
			expect(after.folders.map((one) => one.id)).toEqual(before.folders.map((one) => one.id));
			const names = [...after.folders, ...after.audits, ...after.sections].map((one) => one.name);
			expect(names.join('\n')).not.toMatch(
				/\b(Plant|Subsidiary|Region|Office|Team|Sales|Legal|HR|IT|Business|Ghent|Krakow|Management|Security)\b/
			);
			for (const audit of after.audits)
				expect(audit.name).toBe(
					`CIS v8 — ${after.folders.find((one) => one.id === audit.folder_id)!.name}`
				);
		}
		const small = sampleInOwnWords(generateFeed(42)).folders.map((one) => one.name);
		expect(small).toEqual(expect.arrayContaining(['Groupe', 'Usine Lyon', 'Filiale Ibérie', '']));
	});
});
