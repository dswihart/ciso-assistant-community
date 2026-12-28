/**
 * A chart in a card of a dashboard. A card can be a sixth of the window wide and one row high, and the sizes
 * of its chart are made for a large one: the names of a wide legend lie on the ring, and a low chart has no
 * height left for its lines. Here the legend gets the side or the lower edge, whichever leaves the larger
 * ring, and a low chart gives its height to the drawing.
 */
import { drawnWidth, figureInRing, LEGEND_ROW, legendHeight, ringRoom } from './chartRoom.js';

/** Mark of a legend, its space, the edge and the space to the chart, in px. */
const MARK = 55;
/** A chart with an axis that is lower than this has no room for slanted dates. */
const LOW = 150;
/** A gauge with a smaller radius has no room for its needle and its numbers. */
const SMALL = 75;
/** The names beside a chart with axes take no more than this share of the width. */
const MOST = 0.45;

type Measure = (text: unknown, size?: number) => number;

const share = (value: unknown, whole: number): number =>
	typeof value === 'string' && value.endsWith('%')
		? (parseFloat(value) / 100) * whole
		: Number(value);
const percent = (value: number, whole: number): string =>
	`${Math.round((value / whole) * 1000) / 10}%`;

const BESIDE = { orient: 'vertical', left: 'auto', right: 10, top: 'center', bottom: 'auto' };
const BELOW = { orient: 'horizontal', left: 'center', right: 'auto', top: 'auto', bottom: 0 };

/** The height of a legend below the chart. Names that would take more than `most` of it stand in one row to
 *  page through. */
function below(names: unknown[], width: number, height: number, most: number) {
	const all = legendHeight(names, width);
	const plain = all <= Math.max(LEGEND_ROW, height * most);
	return { taken: plain ? all : LEGEND_ROW, type: plain ? 'plain' : 'scroll' };
}

function ring(option: any, pie: any, width: number, height: number, measure: Measure): any {
	const names = (pie.data ?? []).map((part: any) => part.name);
	const half = Math.min(width, height) / 2;
	const radii = [pie.radius].flat().map((radius) => share(radius, half));
	const [x, y] = pie.center.map((part: unknown, i: number) => share(part, i ? height : width));
	const outer = radii.at(-1)!;
	const beside = Math.max(0, ...names.map((name: unknown) => measure(name))) + MARK;
	const { taken, type } = below(names, width, height, 0.55);
	const free =
		option.legend.orient === 'vertical'
			? x + outer <= width - beside
			: y + outer <= height - taken - 10;
	if (free) return option;

	const inner = (radii.length > 1 ? radii[0] : 0) / half;
	const room = { height, outer: outer / half, inner };
	const left = ringRoom({ ...room, width: Math.max(1, width - beside) });
	const above = ringRoom({ ...room, width, legend: taken });
	// In a very small box `ringRoom` gives a ring that is larger than its room.
	const leftOuter = Math.min(left.radius[1], (width - beside) / 2 - 2);
	const aboveOuter = Math.min(above.radius[1], (height - taken) / 2 - 2);
	// Whole names in a column are read more easily, so the side needs only about as much.
	const side = leftOuter >= aboveOuter * 0.85;
	const size = Math.max(8, side ? leftOuter : aboveOuter);
	const [cx, cy] = side ? [(width - beside) / 2, height / 2] : [width / 2, (height - taken) / 2];
	return {
		...option,
		legend: { ...option.legend, ...(side ? BESIDE : BELOW), type: side ? 'scroll' : type },
		series: [
			{
				...pie,
				center: [percent(cx, width), percent(cy, height)],
				radius:
					radii.length > 1
						? [percent((size * radii[0]) / outer, half), percent(size, half)]
						: percent(size, half)
			}
		]
	};
}

function axes(option: any, width: number, height: number, measure: Measure): any {
	const out = { ...option, grid: { ...option.grid } };
	const series: any[] = [option.series].flat();
	const low = height < LOW;
	if (low) {
		// The name of a target line stands above it.
		out.grid.top = Math.min(out.grid.top, series.some((one) => one.markLine) ? 20 : 8);
		out.grid.bottom = Math.min(out.grid.bottom, 24);
		out.xAxis = {
			...option.xAxis,
			axisLabel: { ...option.xAxis.axisLabel, rotate: 0, hideOverlap: true }
		};
	}
	if (option.legend && option.legend.show !== false) {
		const names = series.map((one) => one.name);
		const beside = Math.max(0, ...names.map((name) => measure(name))) + MARK;
		const { taken, type } = below(names, width, height, 0.4);
		const plot = height - out.grid.top - out.grid.bottom;
		if (beside <= Math.max(out.grid.right, width * MOST) || plot - taken < 40) {
			const right = Math.min(Math.max(out.grid.right, beside), Math.round(width * MOST));
			out.grid.right = right;
			out.legend = {
				...option.legend,
				...BESIDE,
				// Only where there is no room at all for the whole name.
				...(beside > right && {
					textStyle: { width: Math.max(20, right - MARK), overflow: 'truncate' },
					tooltip: { show: true }
				})
			};
		} else {
			out.grid.right = 20;
			out.grid.bottom += taken;
			out.legend = { ...option.legend, ...BELOW, type };
		}
	}
	// The name of a target ends where the line ends. In a very narrow card it starts outside then: it
	// moves to the right, into the space beside the chart.
	const inside = (one: any) => {
		const label = one.markLine?.label;
		const room = width - out.grid.right - 2 - measure(label?.formatter);
		// ECharts leaves 5 px.
		if (!label || room >= 5) return one;
		const distance = [Math.max(room, -out.grid.right), 5];
		return { ...one, markLine: { ...one.markLine, label: { ...label, distance } } };
	};
	out.series = series.map(inside);
	if (low) {
		const plot = height - out.grid.top - out.grid.bottom;
		out.yAxis = { ...option.yAxis, splitNumber: Math.max(1, Math.min(5, Math.floor(plot / 20))) };
	}
	return out;
}

/** The value stands alone in the arc, and the target below it. */
function gauge(option: any, one: any, width: number, height: number): any {
	const radius = share(one.radius, Math.min(width, height) / 2);
	if (radius >= SMALL) return option;
	const value = String(one.detail.formatter?.(one.data?.[0]?.value) ?? '');
	const { stroke, size } = figureInRing(radius, one.progress.width, one.detail.fontSize, value);
	return {
		...option,
		series: [
			{
				...one,
				center: ['50%', '50%'],
				progress: { ...one.progress, width: stroke },
				axisLine: { lineStyle: { ...one.axisLine.lineStyle, width: stroke } },
				pointer: { ...one.pointer, show: false },
				axisLabel: { ...one.axisLabel, show: false },
				detail: { ...one.detail, fontSize: size, offsetCenter: [0, 0] },
				title: { ...one.title, offsetCenter: [0, '75%'] }
			}
		]
	};
}

/** The option of a widget with room for its parts in a box of that size. The one given stays as it is. */
export function widgetRoom(
	option: any,
	width: number,
	height: number,
	measure: Measure = drawnWidth
): any {
	if (!width || !height) return option;
	const first = [option.series].flat()[0];
	if (first?.type === 'gauge') return gauge(option, first, width, height);
	if (first?.type === 'pie')
		return option.legend?.show === false ? option : ring(option, first, width, height, measure);
	// A sparkline has no axis and no room for one.
	return option.xAxis && option.xAxis.show !== false
		? axes(option, width, height, measure)
		: option;
}

const usual = new WeakMap<Element, any>();

/** The option of the widget in that box. In the narrow layout echartsTheme.ts places the legend, and a low
 *  card has got a height for its chart (large-text.css). Only a gauge can still be too small for its numbers. */
export function optionInCard(box: HTMLElement, option: any, narrow: boolean): any {
	if (narrow) {
		usual.delete(box);
		const [one] = [option?.series].flat();
		return one?.type === 'gauge' ? widgetRoom(option, box.clientWidth, box.clientHeight) : option;
	}
	usual.set(box, { ...option, backgroundColor: 'transparent' });
	return widgetRoom(option, box.clientWidth, box.clientHeight);
}

/** The option with the parts hidden that the person has hidden in the legend of that chart. */
export function withHidden(option: any, chart: any): any {
	const selected = option?.legend && chart.getOption()?.legend?.[0]?.selected;
	return selected ? { ...option, legend: { ...option.legend, selected } } : option;
}

/** The same option before it was fitted to its card on the screen: a card on paper has another size. */
export const usualOption = (box: Element, chart: any): any => withHidden(usual.get(box), chart);
