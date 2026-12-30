import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cellSide, pinnedEdge, restingPlace } from './pinnedEdge';

describe('the space beside the text of the columns', () => {
	it('gets smaller when the cut column then fits before the buttons', () => {
		// Three columns of 100px. The last one reaches 12px below the buttons: 2px at each of six sides.
		expect(cellSide([100, 200, 300], 288, 8)).toBe(6);
	});

	it('gets larger when it does not: the column then begins behind the buttons', () => {
		expect(cellSide([100, 200, 300], 220, 8)).toBe(13);
	});

	it('stays when no column is cut, and when the first one alone is too wide', () => {
		expect(cellSide([100, 200, 300], 200, 8)).toBe(8);
		expect(cellSide([100, 200, 300], 400, 8)).toBe(8);
		expect(cellSide([500, 600], 400, 8)).toBe(8);
	});
});

describe('where the scrolling comes to rest', () => {
	const places = [0, 240, 480, 500];

	it('goes on to the end of the column, also after one small step over a wide one', () => {
		expect(restingPlace(50, true, places)).toBe(240);
		expect(restingPlace(290, true, places)).toBe(480);
		expect(restingPlace(485, true, places)).toBe(500);
	});

	it('goes back when the scrolling went back', () => {
		expect(restingPlace(430, false, places)).toBe(240);
		expect(restingPlace(190, false, places)).toBe(0);
	});

	it('stays where a column ends, and when it knows no place', () => {
		expect(restingPlace(239, true, places)).toBe(239);
		expect(restingPlace(500, true, places)).toBe(500);
		expect(restingPlace(70, true, [])).toBe(70);
	});
});

describe('a table that is wider than its box', () => {
	let stop = () => {};
	afterEach(() => {
		stop();
		vi.unstubAllGlobals();
		document.body.innerHTML = '';
	});

	/** Columns of 84px of text, with the space from the style sheet or the one that was set. */
	function build(boxWidth: number, position: string) {
		let look = () => {};
		vi.stubGlobal(
			'ResizeObserver',
			class {
				constructor(callback: () => void) {
					look = callback;
				}
				observe() {}
				disconnect() {}
			}
		);
		document.body.innerHTML = `<div id="box"><table><thead><tr>
			<th style="padding: 8px"></th><th></th><th></th><th></th>
			<th class="pinned-end" style="position: ${position}"></th></tr></thead></table></div>`;
		const box = document.getElementById('box')!;
		const table = box.querySelector('table')!;
		const width = () => 84 + 2 * (parseFloat(table.style.getPropertyValue('--cell-side')) || 8);
		const cells = [...table.querySelectorAll('th')];
		cells.forEach((cell, i) => {
			cell.getBoundingClientRect = () => ({ right: (i + 1) * width() }) as DOMRect;
		});
		table.getBoundingClientRect = () => ({ left: 0 }) as DOMRect;
		Object.defineProperty(cells[4], 'offsetWidth', { value: 80 });
		Object.defineProperty(box, 'clientWidth', { value: boxWidth });
		Object.defineProperty(box, 'scrollWidth', { get: () => 4 * width() + 80 });
		stop = pinnedEdge(box)!.destroy;
		look();
		const first = table.style.getPropertyValue('--cell-side');
		look();
		expect(table.style.getPropertyValue('--cell-side')).toBe(first);
		return first;
	}

	it('looks again when rows come, also without a word about the size', async () => {
		build(368, 'sticky');
		const table = document.querySelector('table')!;
		table.style.removeProperty('--cell-side');
		table.append(document.createElement('tbody'));
		await vi.waitFor(() => expect(table.style.getPropertyValue('--cell-side')).toBe('6px'));
	});

	it('does not wait for the next frame, which Safari can hold back while a page opens', async () => {
		vi.stubGlobal('requestAnimationFrame', () => 1);
		build(368, 'sticky');
		const table = document.querySelector('table')!;
		table.style.removeProperty('--cell-side');
		table.append(document.createElement('tbody'));
		await Promise.resolve();
		expect(table.style.getPropertyValue('--cell-side')).toBe('6px');
	});

	it('ends a column where the buttons begin, and stays so when it looks again', () => {
		expect(build(368, 'sticky')).toBe('6px');
	});

	it('comes to rest with a column at the buttons, and brings the focus beside them', () => {
		build(368, 'sticky');
		const box = document.getElementById('box')!;
		expect(box.dataset.pinned).toBe('');
		expect(box.style.getPropertyValue('scroll-padding-inline-end')).toBe('80px');
		build(600, 'sticky');
		expect(document.getElementById('box')!.dataset.pinned).toBeUndefined();
	});

	it('goes on in the direction of a wheel when the scrolling has ended', () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		try {
			build(368, 'sticky');
			const box = document.getElementById('box')!;
			const scrollTo = vi.fn();
			box.scrollTo = scrollTo;
			const go = (left: number) => {
				box.scrollLeft = left;
				box.dispatchEvent(new Event('scroll'));
				box.dispatchEvent(new Event('scrollend'));
			};
			// Four columns of 96px beside the buttons: the last one ends at them after 96px.
			go(20);
			expect(scrollTo).not.toHaveBeenCalled();
			vi.advanceTimersByTime(200);
			expect(scrollTo).toHaveBeenLastCalledWith({ left: 96, behavior: 'smooth' });
			go(96);
			go(70);
			vi.advanceTimersByTime(200);
			expect(scrollTo).toHaveBeenLastCalledWith({ left: 0, behavior: 'smooth' });
			expect(scrollTo).toHaveBeenCalledTimes(2);
			go(30);
			stop();
			vi.advanceTimersByTime(200);
			expect(scrollTo).toHaveBeenCalledTimes(2);
		} finally {
			vi.useRealTimers();
		}
	});

	it('is left alone when it fits, and on a phone, where nothing is pinned', () => {
		expect(build(600, 'sticky')).toBe('');
		expect(build(368, 'static')).toBe('');
	});
});

describe('the style sheet', () => {
	const css = readFileSync('src/lib/fork/screens/access.css', 'utf8');

	it('uses the space for all cells but the buttons', () => {
		expect(css).toMatch(
			/table\[style\*='--cell-side'\] > \* > tr > :not\(\.pinned-end\) \{\s*padding-inline: var\(--cell-side\);/
		);
	});

	it('stops the scrolling of a finger where a column ends, and at the start', () => {
		const rule = css
			.match(
				/@media \(hover: none\) and \(pointer: coarse\) \{\s*\[data-pinned\] \{([\s\S]*?)\n\t\}/
			)![1]
			.replace(/\s+/g, ' ');
		expect(css.match(/scroll-snap-type/g)).toHaveLength(1);
		expect(rule).toContain('scroll-snap-type: x proximity;');
		expect(rule).toContain('> th { scroll-snap-align: none end;');
		expect(rule).toContain('&:first-child { scroll-snap-align: none start; }');
	});

	it('gives the bar with Save in a dialog the padding of the dialog, at every text size', () => {
		const rule = css.match(/\.modal-example-form\.p-4 form \.sticky\.bottom-0 \{([^}]*)\}/)![1];
		expect(rule).toContain('margin-bottom: calc(-4 * var(--spacing));');
		expect(rule).toContain('bottom: calc(-4 * var(--spacing));');
		expect(rule).not.toContain('rem');
	});

	it('leaves that bar where it is with large text, which takes it off the edge of the window', () => {
		expect(css).toContain(
			":root:not([data-text='large']) .modal-backdrop .modal-example-form.p-4 form .sticky.bottom-0 {"
		);
		const large = readFileSync('src/lib/fork/screens/large-text.css', 'utf8');
		expect(large).toMatch(/form \.sticky\.bottom-0,[^}]*position: relative;/);
	});

	it('finds the marks it looks for in the pages', () => {
		const table = readFileSync('src/lib/components/ModelTable/ModelTable.svelte', 'utf8');
		expect(table).toMatch(/<th\s+class="[^"]*\bpinned-end\b/);
		expect(table).toMatch(/overflow-x-auto[^>]*use:pinnedEdge/);
		const dialog = readFileSync('src/lib/components/Modals/CreateModal.svelte', 'utf8');
		expect(dialog).toMatch(/'card [^']*\bp-4\b/);
	});
});
