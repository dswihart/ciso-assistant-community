import { get } from 'svelte/store';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TEXT_SIZE_CHANGED } from '#lib/fork/screens/textSize.js';

/** A window of this width, used with a finger or a mouse. */
async function onTop(width: number, finger: boolean): Promise<boolean> {
	vi.resetModules();
	vi.stubGlobal('matchMedia', (query: string) => ({
		matches: query.split(',').some((part) => {
			const under = /width < ([\d.]+)rem/.exec(part);
			return (!under || width < 16 * +under[1]) && (!part.includes('pointer: coarse') || finger);
		}),
		addEventListener: () => {},
		removeEventListener: () => {}
	}));
	const { isToastOnTop } = await import('#lib/utils/viewport.js');
	let value = false;
	isToastOnTop.subscribe((now) => (value = now))();
	return value;
}

afterEach(() => vi.unstubAllGlobals());

/** Which widths count as narrow when the browser has this font size. */
async function narrow(width: number, fontSize: number) {
	vi.resetModules();
	vi.stubGlobal('matchMedia', (query: string) => {
		const [, limit, unit] = /width(?: <|:) ([\d.]+)(px|rem)/.exec(query)!;
		return {
			matches: width < +limit * (unit === 'rem' ? fontSize : 1),
			addEventListener: () => {},
			removeEventListener: () => {}
		};
	});
	const now = await import('#lib/utils/viewport.js');
	return [now.isBelowSm, now.isBelowMd, now.isBelowXl].map((store) => get(store));
}

describe('the narrow layout starts where the breakpoints of the style sheet are', () => {
	it.each([
		['usual text', 768, 16, [false, false, true]],
		['usual text', 767, 16, [false, true, true]],
		['usual text', 1280, 16, [false, false, false]],
		['text at 150 %', 1151, 24, [false, true, true]],
		['text at 150 %', 1536, 24, [false, false, true]],
		['text at 200 %', 1535, 32, [false, true, true]],
		['text at 200 %', 1024, 32, [true, true, true]]
	])('%s, window of %spx', async (_, width, fontSize, below) => {
		expect(await narrow(width, fontSize)).toEqual(below);
	});
});

describe('the text size changes while the app is open', () => {
	/** As in Chromium: the answer changes with the font size, but no `change` is sent. */
	async function open(width: number) {
		vi.resetModules();
		let fontSize = 16;
		const heard = new Set<() => void>();
		vi.stubGlobal('matchMedia', (query: string) => ({
			get matches() {
				return width < fontSize * Number(/width < ([\d.]+)rem/.exec(query)?.[1]);
			},
			addEventListener: (_: string, listener: () => void) => heard.add(listener),
			removeEventListener: (_: string, listener: () => void) => heard.delete(listener)
		}));
		const change = (px: number, large = false) => {
			fontSize = px;
			if (large) document.documentElement.dataset.text = 'large';
			else delete document.documentElement.dataset.text;
			window.dispatchEvent(new Event(TEXT_SIZE_CHANGED));
		};
		return { ...(await import('#lib/utils/viewport.js')), change, heard };
	}

	it('the code follows in both directions, and says each change once', async () => {
		const { isBelowMd, change, heard } = await open(1000);
		const seen: boolean[] = [];
		const stop = isBelowMd.subscribe((now) => seen.push(now));
		change(24);
		// A browser that does send it, too.
		heard.forEach((listener) => listener());
		change(26);
		change(16);
		expect(seen).toEqual([false, true, false]);
		stop();
		expect(heard.size).toBe(0);
		change(24);
		expect(seen).toHaveLength(3);
	});

	it('no bar of a page is pinned under the mark for large text, in a wide window too', async () => {
		const { isBelowMd, isBelowXl, change } = await open(1280);
		const seen: boolean[] = [];
		const stop = isBelowXl.subscribe((now) => seen.push(now));
		change(16, true);
		expect(get(isBelowMd)).toBe(false);
		change(16);
		expect(seen).toEqual([false, true, false]);
		stop();
	});
});

describe('a message comes at the top', () => {
	it.each([
		['a phone', 390, true, true],
		['a phone held sideways', 844, true, true],
		['a tablet', 820, true, true],
		['a tablet held sideways', 1180, true, true],
		['a narrow window with a mouse', 600, false, true],
		['a window with a mouse that has the button for the menu', 767, false, true],
		['a window with a mouse and the menu at its side', 768, false, false],
		['a window with a mouse', 1280, false, false]
	])('%s', async (_, width, finger, top) => {
		expect(await onTop(width, finger)).toBe(top);
	});
});
