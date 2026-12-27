import { afterEach, describe, expect, it, vi } from 'vitest';
import { TEXT_SIZE_CHANGED, isCrowded, textScale, watchTextSize } from './textSize';

let width = 80;
let changed: () => void = () => {};

function start() {
	vi.stubGlobal(
		'ResizeObserver',
		class {
			constructor(callback: () => void) {
				changed = callback;
			}
			observe() {}
			disconnect() {}
		}
	);
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
		measureText: () => ({ width: 80 })
	} as any);
	vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
		() => ({ width }) as DOMRect
	);
	return watchTextSize();
}

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	delete document.documentElement.dataset.text;
	delete document.documentElement.dataset.paperText;
	width = 80;
});

describe('the size of the text', () => {
	it('is the usual one when nothing could be measured', () => {
		expect(textScale(0, 80)).toBe(1);
		expect(textScale(80, 0)).toBe(1);
	});

	it.each([
		// text size, width of the window, is it short of room
		[1, 390, false],
		[1, 1024, false],
		[1.25, 1024, false],
		[1.5, 390, true],
		[1.5, 1280, true],
		[1.5, 1440, true],
		[1.5, 1535, true],
		[1.5, 1536, false],
		// What a browser measures at 24px
		[1.5001229, 1535, true],
		[1.5001229, 1536, false],
		[1.5, 1920, false],
		[2, 1920, true],
		[2, 2560, false]
	])('at %s times in a window of %spx: short of room is %s', (scale, width, crowded) => {
		expect(isCrowded(scale, width)).toBe(crowded);
	});

	it('is looked at again when the window changes', () => {
		const wide = (px: number) => {
			vi.stubGlobal('innerWidth', px);
			window.dispatchEvent(new Event('resize'));
			return document.documentElement.dataset.text;
		};
		width = 120;
		const stop = start();
		expect(wide(1920)).toBeUndefined();
		expect(wide(1280)).toBe('large');
		expect(wide(1600)).toBeUndefined();
		stop();
		expect(wide(1280)).toBeUndefined();
	});

	it('is large on paper in every window, because a sheet is narrow', () => {
		const marks = () => {
			const { text, paperText } = document.documentElement.dataset;
			return [text, paperText];
		};
		vi.stubGlobal('innerWidth', 1920);
		width = 120;
		const stop = start();
		expect(marks()).toEqual([undefined, 'large']);
		width = 80;
		changed();
		expect(marks()).toEqual([undefined, undefined]);
		stop();
	});

	it('is told to the style sheet when it is large, and taken back later', () => {
		const stop = start();
		expect(document.documentElement.dataset.text).toBeUndefined();
		width = 160;
		changed();
		expect(document.documentElement.dataset.text).toBe('large');
		width = 90;
		changed();
		expect(document.documentElement.dataset.text).toBeUndefined();
		stop();
		expect(document.body.textContent).not.toContain('0000000000');
	});

	it('sends a sign after each change, when the mark is there already, and none without a change', () => {
		const marks: unknown[] = [];
		const listen = () => marks.push(document.documentElement.dataset.text);
		window.addEventListener(TEXT_SIZE_CHANGED, listen);
		const stop = start();
		marks.length = 0;
		changed();
		window.dispatchEvent(new Event('resize'));
		expect(marks).toEqual([]);
		for (const next of [160, 200, 80]) {
			width = next;
			changed();
			changed();
		}
		expect(marks).toEqual(['large', 'large', undefined]);
		// Large text that gets short of room in a smaller window.
		width = 120;
		vi.stubGlobal('innerWidth', 1920);
		changed();
		vi.stubGlobal('innerWidth', 1280);
		window.dispatchEvent(new Event('resize'));
		expect(marks.slice(3)).toEqual([undefined, 'large']);
		stop();
		window.removeEventListener(TEXT_SIZE_CHANGED, listen);
	});
});
