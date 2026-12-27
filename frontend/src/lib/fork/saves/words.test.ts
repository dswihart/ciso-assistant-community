import { describe, expect, it } from 'vitest';
import { inWords, onlyDifferent } from './words';

const ID = '11111111-1111-4111-8111-111111111111';

describe('inWords', () => {
	it.each([
		[null, 'empty'],
		[[], 'empty'],
		[false, 'No'],
		[0, '0'],
		['Fire', 'Fire'],
		[ID, undefined],
		[['a', ID], undefined]
	])('writes %s as %s', (value, words) => {
		expect(inWords('name', value)).toBe(words);
	});

	it('writes a file by its name', () => {
		expect(inWords('attachment', new File(['x'], 'x.txt'))).toBe('x.txt');
	});

	it('writes a point in time without its technical form', () => {
		expect(inWords('reported_at', '2026-10-01T12:02:00Z')).toMatch(/October .*2026/);
	});

	it('takes the words of the choices on the page', () => {
		const page = {
			selectOptions: { status: [{ label: 'inProgress', value: 'in_progress' }] },
			probabilityChoices: [{ label: 'Likely', value: 2 }],
			treatmentChoices: [{ label: 'Accept', value: 'accept' }],
			strengthOfKnowledgeChoices: { 1: { name: 'Medium' } }
		};
		expect(inWords('status', 'in_progress', page)).toBe('In progress');
		expect(inWords('current_proba', 2, page)).toBe('Likely');
		expect(inWords('treatment', 'accept', page)).toBe('Accepted');
		expect(inWords('strength_of_knowledge', 1, page)).toBe('Medium');
	});

	it('writes answers with the text of the question and of the choice', () => {
		const questions = {
			'urn:q:1': { text: 'Is it locked?', choices: [{ urn: 'urn:c:1', value: 'Yes, at night' }] },
			'urn:q:2': { text: 'Why?' }
		};
		const answers = { 'urn:q:1': 'urn:c:1', 'urn:q:2': null };
		expect(inWords('answers', answers, { requirement: { questions } })).toBe(
			'Is it locked?: Yes, at night\nWhy?: empty'
		);
	});
});

describe('onlyDifferent', () => {
	it('leaves out what is the same on both sides', () => {
		expect(onlyDifferent({ a: 1, b: 2 }, { a: 1, b: 3, c: 4 })).toEqual([
			{ b: 2, c: undefined },
			{ b: 3, c: 4 }
		]);
		expect(onlyDifferent('a', { b: 1 })).toEqual(['a', { b: 1 }]);
	});
});
