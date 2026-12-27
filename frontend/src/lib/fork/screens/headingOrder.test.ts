import { afterEach, describe, expect, it, vi } from 'vitest';
import { levelsWithoutGap, watchHeadings } from './headingOrder';

describe('levels without a gap', () => {
	it.each([
		['a page that goes on with h3', [1, 3, 3], [1, 2, 2]],
		['h4 under h4 stays beside it', [1, 4, 4, 4], [1, 2, 2, 2]],
		['a gap further down', [1, 3, 6, 6, 3], [1, 2, 3, 3, 2]],
		['an h2 after an h3', [1, 3, 2, 3], [1, 2, 2, 3]],
		['nothing to do', [1, 2, 3, 2, 3, 4], [1, 2, 3, 2, 3, 4]],
		['the first heading keeps its level', [3, 1, 3], [3, 1, 2]],
		['no heading', [], []]
	])('%s', (_, found, levels) => {
		expect(levelsWithoutGap(found)).toEqual(levels);
	});

	it('never goes down more than one level at a time', () => {
		const levels = levelsWithoutGap([1, 4, 6, 2, 5, 3, 6, 1, 6]);
		levels.slice(1).forEach((level, i) => expect(level - levels[i]).toBeLessThanOrEqual(1));
	});
});

describe('watching a page', () => {
	let stop = () => {};
	afterEach(() => {
		stop();
		vi.useRealTimers();
	});

	const levelOf = (id: string) => document.getElementById(id)!.getAttribute('aria-level');

	it('says the level and changes no element', () => {
		document.body.innerHTML = '<h1>Title</h1><h4 id="a">Scope</h4><h2 id="b">Status</h2>';
		stop = watchHeadings();
		expect([levelOf('a'), levelOf('b')]).toEqual(['2', null]);
		expect(document.getElementById('a')!.tagName).toBe('H4');
	});

	it('leaves a level alone that the page sets itself', () => {
		document.body.innerHTML = '<h1>Title</h1><h4 id="a" aria-level="5">Scope</h4>';
		stop = watchHeadings();
		expect(levelOf('a')).toBe('5');
	});

	it('follows what comes later, and takes its own level back', async () => {
		vi.useFakeTimers();
		document.body.innerHTML = '<h1>Title</h1><div id="slot"></div><h3 id="a">Scope</h3>';
		stop = watchHeadings();
		expect(levelOf('a')).toBe('2');
		document.getElementById('slot')!.innerHTML = '<h2>Part</h2>';
		await vi.advanceTimersByTimeAsync(150);
		expect(levelOf('a')).toBe(null);
	});
});
