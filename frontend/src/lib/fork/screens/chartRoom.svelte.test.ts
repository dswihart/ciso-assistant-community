import { render, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ActivityTracker from '#lib/components/DataViz/ActivityTracker.svelte';
import RingProgress from '#lib/components/DataViz/RingProgress.svelte';
import BarChart from '#lib/components/Chart/BarChart.svelte';
import CalendarHeatmap from '#lib/components/Chart/CalendarHeatmap.svelte';
import ComparisonRadarChart from '#lib/components/Chart/ComparisonRadarChart.svelte';
import DonutChart from '#lib/components/Chart/DonutChart.svelte';
import LossExceedanceCurve from '#lib/components/Chart/LossExceedanceCurve.svelte';
import RadarChart from '#lib/components/Chart/RadarChart.svelte';

// The generated translations are tens of MB, and the chart needs a real canvas.
vi.mock('#paraglide/messages.js', () => ({
	m: new Proxy({}, { get: (_, key) => () => String(key), has: () => true })
}));
vi.mock('#paraglide/runtime.js', () => ({ getLocale: () => 'en' }));
vi.mock('#lib/utils/i18n.js', () => ({ safeTranslate: (key: string) => key }));
vi.mock('#lib/utils/helpers.js', () => ({
	escapeHtml: (text: string) => text,
	roundScore: (value: number) => value
}));
vi.mock('echarts', () => ({ graphic: { LinearGradient: class {} } }));
const mount = vi.hoisted(() => vi.fn());
const phone = vi.hoisted(() => ({ value: false }));
vi.mock('#lib/utils/echartsTheme.js', () => ({
	mountThemeAwareChart: mount,
	isCompactViewport: () => phone.value,
	isDarkTheme: () => false
}));

let size = [0, 0];
/** The option a chart draws in a box of that size. */
async function drawn(component: any, props: any, width: number, height: number): Promise<any> {
	size = [width, height];
	render(component, { props });
	await waitFor(() => expect(mount).toHaveBeenCalled());
	return mount.mock.calls[0][2]();
}

beforeEach(() => {
	mount.mockReset();
	phone.value = false;
	vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => size[0]);
	vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => size[1]);
});
afterEach(() => vi.restoreAllMocks());

describe('ring charts', () => {
	const values = ['Not assessed', 'Partially compliant', 'Non compliant', 'Compliant', 'N/A'].map(
		(name) => ({ name, value: 5 })
	);
	const props = { name: 'a', title: 'Compliance', orientation: 'horizontal', values };

	it('keeps the ring clear of the title and the legend', async () => {
		const [ring] = (await drawn(DonutChart, { ...props, showPercentage: true }, 224, 256)).series;
		expect(ring.center[1] - ring.radius[1]).toBeGreaterThan(36);
		expect(ring.center[1] + ring.radius[1]).toBeLessThan(256 - 3 * 24);
		expect(ring.label.formatter({ percent: 38.68 })).toBe('39%');
	});

	it('leaves a phone to echartsTheme.ts', async () => {
		phone.value = true;
		const [ring] = (await drawn(DonutChart, props, 224, 256)).series;
		expect(ring).toMatchObject({ radius: ['40%', '70%'], center: ['50%', '45%'] });
	});

	it('puts a gauge below its title and its figure inside the ring', async () => {
		const [gauge] = (
			await drawn(
				RingProgress,
				{ value: 2.38, max: 4, title: 'Maturity', strokeWidth: 32, fontSize: 32 },
				500,
				192
			)
		).series;
		expect(gauge.center).toEqual(['50%', '55%']);
		expect(gauge.progress.width).toBeLessThan(32);
		expect(gauge.axisLine.lineStyle.width).toBe(gauge.progress.width);
	});

	it('leaves a gauge without a title where it is', async () => {
		expect((await drawn(RingProgress, { value: 1, max: 4 }, 500, 400)).series[0]).toMatchObject({
			center: ['50%', '45%'],
			progress: { width: 20 },
			detail: { fontSize: 32 }
		});
	});

	it('keeps the names of three entries apart from the figures', async () => {
		const metrics = { progress: { audits: 1, controls: 2, evidences: 3 } };
		const { data } = (await drawn(ActivityTracker, { metrics }, 400, 400)).series[0];
		const y = (part: any) => parseFloat(part.offsetCenter[1]);
		for (const [i, entry] of data.entries()) {
			expect(y(entry.detail) - y(entry.title)).toBeGreaterThanOrEqual(12);
			if (i) expect(y(entry.title) - y(data[i - 1].detail)).toBeGreaterThanOrEqual(12);
		}
	});
});

describe('names and tags', () => {
	it('leaves room for the bars beside a long name', async () => {
		const names = { name: 'b', labels: ['x'.repeat(80)], values: [3] };
		const option = await drawn(BarChart, { ...names, horizontal: true }, 500, 300);
		expect(option.yAxis.axisLabel).toMatchObject({ width: 180, overflow: 'truncate' });
		mount.mockReset();
		expect((await drawn(BarChart, names, 500, 300)).xAxis.axisLabel).toEqual({ interval: 0 });
	});

	it('breaks long names around a radar', async () => {
		const { radar } = await drawn(RadarChart, { name: 'c', values: [1], labels: [] }, 360, 320);
		expect(radar.axisName.formatter('Payment page skimming')).toBe('Payment\npage\nskimming');
		expect(radar.radius).toBe('58%');
	});

	it('shows both names of a comparison', async () => {
		const props = { labels: [], baseData: [], compareData: [], baseName: 'A', compareName: 'B' };
		const { legend } = await drawn(ComparisonRadarChart, props, 480, 384);
		expect(legend).toMatchObject({ orient: 'vertical', textStyle: { width: 420 } });
		expect(legend.type).toBeUndefined();
		phone.value = true;
		mount.mockReset();
		expect((await drawn(ComparisonRadarChart, props, 300, 384)).legend.type).toBe('scroll');
	});

	it('keeps the threshold tag between the legend and the chart, inside the box', async () => {
		const data = [
			[1, 1],
			[1e6, 0]
		];
		const props = { data, inherentData: data, residualData: data, toleranceData: data };
		const option = await drawn(
			LossExceedanceCurve,
			{ ...props, lossThreshold: 9e5, xMax: 1e6 },
			450,
			400
		);
		// 20 px, two rows of the legend and the tag.
		expect(option.grid.top).toBeGreaterThanOrEqual(20 + 48 + 28);
		expect(option.grid.left).toBeGreaterThanOrEqual(70);
		const lines = option.series.find((s: any) => s.markLine);
		expect(lines.markLine.label.align).toBe('right');
	});

	it('gives the weekday names of the calendar 40 px', async () => {
		expect((await drawn(CalendarHeatmap, { name: 'd', year: 2026 }, 900, 200)).calendar.left).toBe(
			40
		);
	});
});
