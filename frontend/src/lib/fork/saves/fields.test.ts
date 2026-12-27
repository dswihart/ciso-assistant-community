import { describe, expect, it } from 'vitest';
import { changedFields, same, withMarkOf } from './fields';

describe('changedFields', () => {
	it('names only what differs from what was loaded', () => {
		const loaded = { name: 'Fire', status: 'open', assets: ['a', 'b'], description: null };
		const now = { name: 'Flood', status: 'open', assets: ['b', 'a'], description: '' };
		expect(changedFields(loaded, now)).toEqual(['name']);
	});

	it('names a field that a form changed without marking it as touched', () => {
		expect(changedFields({ state: 'a' }, { state: 'b' }, {})).toEqual(['state']);
	});

	it('names a cleared field and an emptied list', () => {
		const loaded = { due: '2026-01-01', owner: ['a'] };
		expect(changedFields(loaded, { due: undefined, owner: [] })).toEqual(['due', 'owner']);
	});

	it('names another order only when a person made it', () => {
		const [loaded, now] = [{ values: ['a', 'b'] }, { values: ['b', 'a'] }];
		expect(changedFields(loaded, now)).toEqual([]);
		expect(changedFields(loaded, now, { values: { 0: true } })).toEqual(['values']);
	});

	it('always names a chosen file', () => {
		const file = new File(['x'], 'x.txt');
		expect(changedFields({}, { attachment: file })).toEqual(['attachment']);
	});
});

describe('same', () => {
	it('keeps false and 0 apart from nothing', () => {
		expect(same(false, null)).toBe(false);
		expect(same(0, '')).toBe(false);
	});

	it('looks into nested values', () => {
		expect(same({ a: { b: 1 } }, { a: { b: 1, c: null } })).toBe(true);
		expect(same({ a: [{ b: 1 }] }, { a: [{ b: 2 }] })).toBe(false);
		expect(same(new Date(1), new Date(2))).toBe(false);
	});
});

describe('withMarkOf', () => {
	const old = 'id.7.assets:aa,name:bb';

	it('takes over the mark of one field, and nothing else', () => {
		expect(withMarkOf(['assets'], old, 'id.9.assets:cc,name:dd')).toBe('id.7.assets:cc,name:bb');
	});

	it('leaves a tag alone that it cannot join', () => {
		expect(withMarkOf(['assets'], old, 'other.9.assets:cc')).toBe(old);
		expect(withMarkOf(['status'], old, 'id.9.assets:cc')).toBe(old);
		expect(withMarkOf(['assets'], old, 'nonsense')).toBe(old);
		expect(withMarkOf(['assets'], 'first', 'second')).toBe('first');
	});
});
