import { afterEach, expect, it, vi } from 'vitest';
import { onlyField, storedLinks } from './onlyField';

const form = { evidences: ['e1'], score: 1, observation: 'old' };
const at = (query: string) => new URL(`http://app/table-mode?/update&id=1${query}`);

afterEach(() => vi.unstubAllGlobals());

it('keeps only the list that the picker is for', () => {
	expect(onlyField(at('&field=evidences'), form)).toEqual({ evidences: ['e1'] });
	expect(onlyField(at(''), form)).toBe(form);
	expect(onlyField(at('&field=other'), form)).toBe(form);
});

it('reads the stored links, and says nothing when it cannot', async () => {
	const fetch = vi.fn().mockResolvedValueOnce(Response.json({ evidences: ['a', 2] }));
	vi.stubGlobal('fetch', fetch);
	expect(await storedLinks('1', 'evidences')).toEqual(['a', '2']);
	fetch.mockResolvedValueOnce(new Response('', { status: 403 })).mockRejectedValueOnce(new Error());
	expect(await storedLinks('1', 'evidences')).toBeUndefined();
	expect(await storedLinks('1', 'evidences')).toBeUndefined();
});
