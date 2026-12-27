import { afterEach, describe, expect, it } from 'vitest';
import { labelScale, readableLabels } from './chartText';

const root = document.documentElement;
afterEach(() => root.style.removeProperty('font-size'));

describe('how much larger the labels get', () => {
	it.each([
		['12px', 1],
		['16px', 1],
		['20px', 1.25],
		['32px', 1.5]
	])('with a text size of %s: %s times', (size, scale) => {
		root.style.fontSize = size;
		expect(labelScale()).toBe(scale);
	});
});

describe('labels of a chart', () => {
	it('are never below 12px, wherever the option names a size', () => {
		const option = {
			xAxis: { axisLabel: { fontSize: 10, color: '#666' } },
			series: [{ type: 'sunburst', levels: [{ label: { fontSize: 8 } }, { label: {} }] }],
			title: { textStyle: { fontSize: 16 } }
		};
		const out = readableLabels(option, 1);
		expect(out.xAxis.axisLabel).toEqual({ fontSize: 12, color: '#666' });
		expect(out.series[0].levels).toEqual([{ label: { fontSize: 12 } }, { label: {} }]);
		expect(out.title.textStyle.fontSize).toBe(16);
		expect(option.xAxis.axisLabel.fontSize).toBe(10);
	});

	it('get the room that their size needs', () => {
		const out = readableLabels(
			{
				a: { fontSize: 8, minAngle: 20 },
				b: { fontSize: 10, width: 100, overflow: 'truncate' },
				c: { fontSize: 10, width: 100 }
			},
			1
		);
		expect(out.a.minAngle).toBe(30);
		expect([out.b.width, out.c.width]).toEqual([120, 100]);
	});

	it('grow with large text, also those without a size of their own', () => {
		const out = readableLabels(
			{
				xAxis: [{ type: 'time' }, { axisLabel: { fontSize: 10, rotate: 45 } }],
				yAxis: { type: 'value' },
				legend: { bottom: 0 },
				series: { type: 'pie', label: { show: true } }
			},
			1.5
		);
		expect(out.xAxis[0].axisLabel).toEqual({ fontSize: 18 });
		expect(out.xAxis[1].axisLabel).toEqual({ fontSize: 18, rotate: 45 });
		expect(out.yAxis.nameTextStyle).toEqual({ fontSize: 18 });
		expect(out.legend).toEqual({ bottom: 0, textStyle: { fontSize: 18 } });
		expect(out.series.label).toEqual({ fontSize: 18, show: true });
	});

	it('get their room from the ring they stand around', () => {
		const pie = { type: 'pie', radius: ['30%', 60] };
		const drawn = (label: any, scale = 1.5) =>
			readableLabels({ series: [{ ...pie, label }] }, scale).series[0].radius;
		expect(drawn({ position: 'outside' })).toEqual(['20%', 40]);
		expect(drawn(undefined)).toEqual(['20%', 40]);
		expect(drawn({ show: false })).toEqual(pie.radius);
		expect(drawn({ position: 'center' })).toEqual(pie.radius);
		expect(drawn({ position: 'outside' }, 1)).toEqual(pie.radius);
	});

	it('grow less inside a gauge, and not at all in a flow with many names', () => {
		const size = (series: any) => readableLabels({ series }, 1.5).series.label.fontSize;
		expect(size({ type: 'gauge' })).toBe(14);
		expect(size({ type: 'sankey', data: Array(6).fill({}) })).toBe(18);
		expect(size({ type: 'sankey', data: Array(40).fill({}) })).toBe(12);
	});

	it('stay at 12px in a treemap, where a larger name would be cut', () => {
		const label = { overflow: 'break', fontSize: 10 };
		for (const scale of [1, 1.5]) {
			const out = readableLabels({ series: { type: 'treemap', label } }, scale);
			expect(out.series.label).toEqual({ overflow: 'break', fontSize: 12 });
		}
	});

	it('leave numbers, functions and drawings of ECharts alone', () => {
		class Gradient {
			fontSize = 5;
		}
		const data = [
			[1, 2],
			[3, 4]
		];
		const formatter = () => '';
		const color = new Gradient();
		const out = readableLabels({ series: [{ data, color, label: { formatter } }] }, 1);
		expect(out.series[0].data).toBe(data);
		expect(out.series[0].color).toBe(color);
		expect(out.series[0].label.formatter).toBe(formatter);
	});
});
