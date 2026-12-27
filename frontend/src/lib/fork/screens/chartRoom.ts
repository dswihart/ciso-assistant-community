/** Room for the parts of a chart: the title above, the legend below, the figure in the middle.
 *  ECharts places each part by itself, so in a small box they lie on each other. */

/** Height of the title with its margin, in px. */
const TITLE = 36;
/** Height of one row of the legend, in px. */
const LEGEND_ROW = 24;

/** About the width of a text in px. Letters of Chinese, Japanese and Korean are as wide as high. */
export const textWidth = (text: unknown, size = 12): number =>
	[...String(text ?? '')].reduce((sum, c) => sum + (c > '⺀' ? 1 : 0.5), 0) * size;

let pen: CanvasRenderingContext2D | null | undefined;

/** The width of a text in px as the browser draws it in a chart. Without a canvas: about that. */
export function drawnWidth(text: unknown, size = 12, weight = 'normal'): number {
	if (pen === undefined) pen = document.createElement('canvas').getContext('2d') ?? null;
	if (!pen) return textWidth(text, size);
	pen.font = `${weight} ${size}px sans-serif`;
	return pen.measureText(String(text ?? '')).width || textWidth(text, size);
}

/** Breaks a text at spaces into lines of that width in px. A longer word breaks inside. ECharts does
 *  this for most texts, but it only shortens the names around a radar. */
export function brokenLines(
	text: unknown,
	width: number,
	size = 12,
	measure: (text: string, size: number) => number = textWidth
): string {
	const lines: string[] = [];
	for (let word of String(text ?? '')
		.split(/\s+/)
		.filter(Boolean)) {
		const last = lines.at(-1);
		if (last !== undefined && measure(`${last} ${word}`, size) <= width) {
			lines[lines.length - 1] = `${last} ${word}`;
			continue;
		}
		while (measure(word, size) > width) {
			let n = [...word].length;
			while (n > 1 && measure([...word].slice(0, n).join(''), size) > width) n -= 1;
			lines.push([...word].slice(0, n).join(''));
			word = [...word].slice(n).join('');
		}
		if (word) lines.push(word);
	}
	return lines.join('\n');
}

/** Rows of a legend that wraps: symbol, space, name, and a gap to the next one. */
export function legendRows(names: unknown[], width: number): number {
	let rows = names.length ? 1 : 0;
	let used = 0;
	for (const name of names) {
		const item = 30 + textWidth(name);
		if (used && used + item > width - 10) {
			rows += 1;
			used = 0;
		}
		used += item + 10;
	}
	return rows;
}

export const legendHeight = (names: unknown[], width: number): number =>
	legendRows(names, width) * LEGEND_ROW;

interface Ring {
	width: number;
	height: number;
	/** Largest outer and inner radius, as a share of half the shorter side. */
	outer: number;
	inner: number;
	titled?: boolean;
	/** Height of a legend below the ring. */
	legend?: number;
	/** Percentages stand around the ring. */
	labels?: boolean;
	/** Fixed centre, as a share of the height. Without it: the middle of the free room. */
	middle?: number;
}

/** Centre and radii of a ring between title and legend. Never larger than `outer`. */
export function ringRoom(r: Ring): { center: [number, number]; radius: [number, number] } {
	const top = r.titled ? TITLE : 0;
	const bottom = r.height - (r.legend ?? 0);
	const y = r.middle === undefined ? (top + bottom) / 2 : r.middle * r.height;
	const free = Math.min(
		y - top - (r.labels ? 14 : 2),
		bottom - y - (r.labels ? 14 : 2),
		r.width / 2 - (r.labels ? 46 : 2)
	);
	const most = (r.outer * Math.min(r.width, r.height)) / 2;
	const outer = Math.round(Math.max(20, Math.min(most, free)));
	return {
		center: [Math.round(r.width / 2), Math.round(y)],
		radius: [Math.round((outer * r.inner) / r.outer), outer]
	};
}

/** Stroke and size of the figure inside a ring, so that the figure does not touch the ring. */
export function figureInRing(
	radius: number,
	stroke: number,
	size: number,
	text: string
): { stroke: number; size: number } {
	if (!(radius > 0)) return { stroke, size };
	const width = Math.min(stroke, Math.round(radius * 0.4));
	// Digits, a point and a percent sign, in bold, as a share of the size.
	const em = [...text].reduce((sum, c) => sum + (c === '%' ? 0.9 : /[.,]/.test(c) ? 0.3 : 0.56), 0);
	const room = 2 * (radius - width) - 12;
	return { stroke: width, size: em ? Math.min(size, Math.max(10, Math.floor(room / em))) : size };
}

/** A percentage without decimals. A small part does not turn into 0 %. */
export const wholePercent = (percent: number): string =>
	percent > 0 && percent < 1 ? '<1%' : `${Math.round(percent)}%`;

/** Calls `redraw` when the chart has got another size, after the chart has drawn itself. */
export function onNewSize(chart: any, redraw: () => any): void {
	const size = () => `${chart.getWidth()}x${chart.getHeight()}`;
	let last = size();
	chart.on('rendered', () => {
		if (size() === last) return;
		last = size();
		setTimeout(() => {
			if (!chart.isDisposed()) chart.setOption(redraw());
		});
	});
}
