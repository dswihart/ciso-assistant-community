import { expect, it } from 'vitest';
import { newEntry } from './newEntry.js';

const OLD = { entry: 'Pump off', observation: '', timestamp: '1' };

it('counts texts as unsaved, and no other field', () => {
	const entry = newEntry(['entry', 'observation']);
	expect(entry.unsaved({ timestamp: '1' })).toBe(false);
	expect(entry.unsaved(OLD)).toBe(true);
});

it('keeps only what was typed after the entry was sent, for the next entry', () => {
	const entry = newEntry(['entry', 'observation']);
	entry.send(OLD);
	expect(entry.begun()).toEqual({});
	entry.accept({ ...OLD, observation: 'More', timestamp: '2' });
	expect(entry.begun()).toEqual({ observation: 'More' });
	entry.send(OLD);
	expect(entry.begun()).toEqual({});
	entry.accept(OLD);
	expect(entry.begun()).toEqual({});
});
