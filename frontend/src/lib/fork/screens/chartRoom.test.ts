import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	brokenLines,
	figureInRing,
	legendRows,
	onNewSize,
	ringRoom,
	titleLines,
	wholePercent
} from './chartRoom';

const RESULTS = [
	'Not assessed',
	'Partially compliant',
	'Non compliant',
	'Compliant',
	'Not applicable'
];

describe('legendRows', () => {
	it('counts the rows of a legend that wraps', () => {
		expect(legendRows(RESULTS, 224)).toBe(4);
		expect(legendRows(RESULTS, 460)).toBe(2);
		expect(legendRows(RESULTS, 1200)).toBe(1);
		expect(legendRows([], 224)).toBe(0);
	});

	it('gives letters of Chinese and Japanese their full width', () => {
		expect(legendRows(['部分的に準拠している', '評価されていない'], 260)).toBe(2);
	});
});

it('breaks a name at spaces, and a longer word inside', () => {
	expect(brokenLines('Payment page skimming through a script', 96)).toBe(
		'Payment page\nskimming through\na script'
	);
	expect(brokenLines('Authentification', 60)).toBe('Authenti-\nfication');
	expect(brokenLines('Recruitment', 48)).toBe('Recruit-\nment');
	expect(brokenLines('部分的に準拠', 36)).toBe('部分的\nに準拠');
	expect(brokenLines(undefined, 60)).toBe('');
});

it('says how much higher a title in several lines is', () => {
	const title = 'Activité de l’année en cours (2026)';
	expect(titleLines(title, 600, 16, false)).toEqual({ text: title, more: 0 });
	const narrow = titleLines(title, 200, 16, false);
	expect(narrow.text.split('\n')).toHaveLength(2);
	expect(narrow.more).toBe(20);
	expect(titleLines('', 200, 16, false)).toEqual({ text: '', more: 0 });
	expect(titleLines(title, 0, 16, false).text).toBe(title);
});

describe('ringRoom', () => {
	const audit = { outer: 0.55, inner: 0.3, titled: true, labels: true };

	it.each([
		[224, 256, 96],
		[224, 224, 48],
		[460, 256, 48],
		[300, 700, 24]
	])('keeps the ring of %i x %i between the title and the legend', (width, height, legend) => {
		const { center, radius } = ringRoom({ width, height, legend, ...audit });
		expect(center[1] - radius[1]).toBeGreaterThanOrEqual(36 + 13);
		expect(center[1] + radius[1]).toBeLessThanOrEqual(height - legend - 13);
		// 46 px beside the ring for the line and "100%".
		expect(center[0] - radius[1]).toBeGreaterThanOrEqual(45);
		expect(radius[0]).toBeLessThan(radius[1]);
	});

	it('does not make a ring larger than it was', () => {
		expect(
			ringRoom({ width: 400, height: 400, outer: 0.7, inner: 0.4, legend: 24 }).radius
		).toEqual([80, 140]);
	});

	it('leaves the centre where a legend stands beside the ring', () => {
		expect(ringRoom({ width: 400, height: 400, outer: 0.7, inner: 0.4, middle: 0.45 })).toEqual({
			center: [200, 180],
			radius: [80, 140]
		});
	});
});

describe('figureInRing', () => {
	it.each([
		[62, 32, 32, '2.38'],
		[58, 26, 26, '100%'],
		[73, 35, 36, '2.38'],
		[58, 26, 26, '66.7%']
	])('keeps a figure inside the hole: %i %i %i %s', (radius, stroke, size, text) => {
		const fit = figureInRing(radius, stroke, size, text);
		const width = [...text].reduce((w, c) => w + (c === '%' ? 0.89 : c === '.' ? 0.28 : 0.56), 0);
		expect(width * fit.size).toBeLessThan(2 * (radius - fit.stroke) - 8);
		expect(fit.size).toBeGreaterThanOrEqual(14);
	});

	it('changes nothing where there is room, or when the size is not known', () => {
		expect(figureInRing(120, 16, 32, '2.38')).toEqual({ stroke: 16, size: 32 });
		expect(figureInRing(0, 32, 32, '2.38')).toEqual({ stroke: 32, size: 32 });
	});
});

it('shows whole percentages, and no 0 % for a part that is there', () => {
	expect([38.68, 6.6, 99.6, 0.4, 0].map(wholePercent)).toEqual(['39%', '7%', '100%', '<1%', '0%']);
});

describe('onNewSize', () => {
	afterEach(() => vi.useRealTimers());

	it('redraws once for a new size, and not after the chart is gone', () => {
		vi.useFakeTimers();
		let width = 300;
		let gone = false;
		let drawn = () => {};
		const chart = {
			getWidth: () => width,
			getHeight: () => 200,
			on: (_: string, handler: () => void) => (drawn = handler),
			isDisposed: () => gone,
			setOption: vi.fn()
		};
		onNewSize(chart, () => ({ width }));
		drawn();
		vi.runAllTimers();
		expect(chart.setOption).not.toHaveBeenCalled();
		width = 200;
		drawn();
		drawn();
		vi.runAllTimers();
		expect(chart.setOption.mock.calls).toEqual([[{ width: 200 }]]);
		width = 100;
		drawn();
		gone = true;
		vi.runAllTimers();
		expect(chart.setOption).toHaveBeenCalledTimes(1);
	});
});
