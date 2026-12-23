import { beforeEach, expect, it, vi } from 'vitest';
import { dropDraft, forgetDrafts, onForget, readDraft, tidyDrafts, writeDraft } from './drafts';

const draft = { text: 'secret', summary: '', base: '2026' };

beforeEach(() => localStorage.clear());

it('gives a draft back to its writer only', () => {
	writeDraft('p1', 'doc', draft);
	expect(readDraft('p1', 'doc')).toMatchObject(draft);
	expect(readDraft('other', 'doc')).toBeUndefined();
	dropDraft('p1', 'doc');
	expect(readDraft('p1', 'doc')).toBeUndefined();
});

it('deletes the drafts of other people and old ones, and nothing else', () => {
	writeDraft('p1', 'new', draft);
	writeDraft('other', 'doc', draft);
	localStorage.setItem('fork-draft:p1:old', JSON.stringify({ ...draft, at: '2020-01-01' }));
	localStorage.setItem('fork-draft:p1:broken', '{');
	localStorage.setItem('theme', 'dark');
	tidyDrafts('p1');
	expect(Object.keys(localStorage).sort()).toEqual(['fork-draft:p1:new', 'theme']);
});

it('signing out deletes all drafts and stops the writers', () => {
	const stop = vi.fn();
	const end = onForget(stop);
	writeDraft('p1', 'doc', draft);
	forgetDrafts();
	end();
	expect(JSON.stringify({ ...localStorage })).not.toContain('secret');
	expect(stop).toHaveBeenCalled();
});

it('keeps the time of a draft that is written again', () => {
	writeDraft('p1', 'doc', { ...draft, at: '2026-12-01', older: { ...draft, at: '2026-11-30' } });
	expect(readDraft('p1', 'doc')).toMatchObject({ at: '2026-12-01', older: { at: '2026-11-30' } });
});

it('goes on without a copy when the storage is full or shut off', () => {
	const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
		throw new DOMException('full', 'QuotaExceededError');
	});
	expect(() => writeDraft('p1', 'doc', draft)).not.toThrow();
	full.mockRestore();
	localStorage.setItem('fork-draft:p1:doc', '{');
	expect(readDraft('p1', 'doc')).toBeUndefined();
});
