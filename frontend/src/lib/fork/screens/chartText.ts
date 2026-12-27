/**
 * Labels of a chart that can be read on a phone: never below 12px, and larger with the text size of
 * the browser. A chart is a drawing with sizes in px, so it does not follow that size by itself.
 */

/** The smallest label, and the size that ECharts gives a label without one. */
export const LABEL = 12;

/** With the text size of the browser up to here. Beyond it the names push the chart itself out. */
const MOST = 1.5;

export function labelScale(): number {
	const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
	return Math.min(MOST, Math.max(1, rem / 16));
}

const isPlain = (value: any): boolean =>
	!!value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;

/**
 * Every size that the option names. With it grows the room that a label needs: the smallest part of a
 * ring that gets one (`minAngle`), and the width at which a name is cut.
 */
function enlarged(value: any, scale: number): any {
	if (!Array.isArray(value) && !isPlain(value)) return value;
	const out: any = Array.isArray(value) ? [...value] : { ...value };
	// What has no size in it stays the same object: rows of data can be long.
	let changed = false;
	for (const key in value) {
		if (!value[key] || typeof value[key] !== 'object') continue;
		out[key] = enlarged(value[key], scale);
		changed ||= out[key] !== value[key];
	}
	if (typeof value.fontSize === 'number') {
		out.fontSize = Math.round(Math.max(value.fontSize, LABEL) * scale);
		const more = out.fontSize / value.fontSize;
		if (typeof value.minAngle === 'number') out.minAngle = Math.round(value.minAngle * more);
		if (typeof value.width === 'number' && value.overflow)
			out.width = Math.round(value.width * more);
		changed ||= more !== 1;
	}
	return changed ? out : value;
}

const each = (value: any, change: (one: any) => any) =>
	Array.isArray(value) ? value.map(change) : value ? change(value) : value;

/**
 * How far the labels of one series can grow. The words inside a ring stand at fixed distances, and a
 * flow with many names has one short line for each. A tile of a treemap does not grow with its name,
 * so a larger name is a cut name: ./chartNames.ts writes them all below it in the size of the text.
 */
function growth(series: any, scale: number): number {
	if (series?.type === 'gauge') return Math.min(scale, 1.2);
	if (series?.type === 'treemap') return 1;
	if (series?.type === 'sankey' && series.data?.length > 20) return 1;
	return scale;
}

/** A ring with its labels outside gives them room: it gets smaller as they get larger. */
function withRoom(series: any, scale: number): any {
	if (series?.type !== 'pie' || !series.radius || series.label?.show === false) return series;
	if (!['outside', undefined].includes(series.label?.position)) return series;
	const smaller = (one: any) =>
		typeof one === 'string' ? `${Math.round(parseFloat(one) / scale)}%` : one / scale;
	return { ...series, radius: each(series.radius, smaller) };
}

/** The option with labels that can be read. The one given stays as it is. */
export function readableLabels(option: any, scale = labelScale()): any {
	const { series, ...rest } = option;
	const drawn = each(series, (one: any) => enlarged(one, growth(one, scale)));
	const same = Array.isArray(series) && drawn.every((one: any, i: number) => one === series[i]);
	const out = enlarged(rest, scale);
	if ('series' in option) out.series = same ? series : drawn;
	if (scale === 1) return out;
	// What the option does not name has the size of ECharts, and that has to grow too.
	const sized = (key: string, by: (one: any) => number) => (one: any) =>
		isPlain(one)
			? { ...one, [key]: { fontSize: Math.round(LABEL * by(one)), ...(one[key] ?? {}) } }
			: one;
	const all = () => scale;
	for (const key of ['xAxis', 'yAxis'])
		if (out[key])
			out[key] = each(each(out[key], sized('axisLabel', all)), sized('nameTextStyle', all));
	if (out.title) out.title = each(out.title, sized('subtextStyle', all));
	if (out.legend) out.legend = each(out.legend, sized('textStyle', all));
	if (out.series) {
		const label = sized('label', (one) => growth(one, scale));
		out.series = each(out.series, (one: any) => withRoom(label(one), scale));
	}
	return out;
}
