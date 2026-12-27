import { expect, it } from 'vitest';
import { newEntry } from './newEntry.js';

const OLD = { entry: 'Pump off', observation: '', timestamp: '1' };

it('does not count an entry as unsaved once the server has stored it', () => {
	const entry = newEntry(['entry', 'observation']);
	expect(entry.unsaved({ timestamp: '1' })).toBe(false);
	expect(entry.unsaved(OLD)).toBe(true);
	entry.send(OLD);
	expect(entry.unsaved(OLD)).toBe(true);
	entry.accept();
	expect(entry.unsaved(OLD)).toBe(false);
});

it('counts what is typed after the entry was sent, and the same words in the next entry', () => {
	const entry = newEntry(['entry', 'observation']);
	entry.send(OLD);
	entry.accept();
	expect(entry.unsaved({ ...OLD, observation: 'More' })).toBe(true);
	entry.empty();
	expect(entry.unsaved(OLD)).toBe(true);
});
