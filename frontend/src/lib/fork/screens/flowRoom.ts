/**
 * A flow chart (sankey) on a phone. ECharts keeps a fifth of the width for the names of the last column,
 * whatever they are, so there they were cut at the edge, and longer names ran over the next column. Here
 * each column gets the room that its names need, and a name goes on in the next line.
 *
 * "Status: Closed", "Status: Fixed": a word that all names of a column begin with stands once, above it.
 * With large text the names may have to be smaller than the text. Then all of them stand below the drawing.
 */
import { LABEL } from './chartText.js';
import { brokenLines, drawnWidth } from './chartRoom.js';

/** Width of a bar, and the space between a bar and a name, in px. */
const BAR = 8;
const GAP = 4;
/** The last column gets no more than this part of the width. */
const MOST = 0.36;
/** The chart may draw with a slightly wider font than the one that is measured here. */
const WIDER = 1.08;

type Measure = (text: string, size: number) => number;

/** The column of each node, from the left. A node that nothing leaves stands in the last one, except
 *  when the nodes are aligned to the left, or when the node says its column itself. */
export function flowColumns(nodes: any[], links: any[], align?: string): number[] {
	const places = new Map(nodes.map((node, i) => [node.name, i]));
	const at = (end: string | number) => (typeof end === 'number' ? end : (places.get(end) ?? -1));
	const pairs = links
		.map((link) => [at(link.source), at(link.target)])
		.filter(([from, to]) => nodes[from] && nodes[to]);
	const columns = nodes.map(() => 0);
	for (let round = 0; round < nodes.length; round += 1)
		for (const [from, to] of pairs) columns[to] = Math.max(columns[to], columns[from] + 1);
	const last = Math.min(Math.max(0, ...columns), nodes.length - 1);
	const leaves = new Set(pairs.map(([from]) => from));
	return nodes.map(
		(node, i) =>
			node.depth ?? (align !== 'left' && !leaves.has(i) ? last : Math.min(columns[i], last))
	);
}

const longestWord = (texts: string[], size: number, measure: Measure): number =>
	Math.max(0, ...texts.flatMap((text) => text.split(/\s+/)).map((word) => measure(word, size)));

/** Each name with its number, column by column: what comes in, or what goes out when that is more. */
export function flowNames(option: any): [string, number][] {
	const flow = [option.series].flat().find((one) => one?.type === 'sankey');
	const { data = [], links = [], nodeAlign } = flow ?? {};
	const sum = (end: 'source' | 'target', node: any, i: number) =>
		links.reduce(
			(all: number, link: any) =>
				link[end] === i || link[end] === node.name ? all + Number(link.value ?? 0) : all,
			0
		);
	const format = flow?.label?.formatter;
	const columns = flowColumns(data, links, nodeAlign);
	return data
		.map((node: any, i: number) => ({
			column: columns[i],
			name: typeof format === 'function' ? format({ name: node.name, data: node }) : node.name,
			value: Math.max(sum('source', node, i), sum('target', node, i))
		}))
		.sort((a: any, b: any) => a.column - b.column)
		.map(({ name, value }: any) => [name, value]);
}

/** The option with room for the names in a chart of that width. The one given stays as it is. */
export function flowOption(option: any, width: number, drawn: Measure = drawnWidth): any {
	const measure: Measure = (text, size) => drawn(text, size) * WIDER;
	const series = [option.series].flat();
	const flow = series.find((one) => one?.type === 'sankey');
	// A chart that names its own edges has thought of the room itself.
	if (!width || !flow?.data?.length || flow.left !== undefined) return option;
	const columns = flowColumns(flow.data, flow.links ?? [], flow.nodeAlign);
	const count = Math.max(...columns) + 1;
	if (count < 2) return option;

	const format = flow.label?.formatter;
	const said: string[] = flow.data.map((node: any) =>
		String(typeof format === 'function' ? format({ name: node.name, data: node }) : node.name)
	);
	const titled = [option.title].flat().some((title: any) => title?.text);
	const heads = Array.from({ length: count }, (_, column) => {
		const own = said.filter((_, i) => columns[i] === column);
		const head = own[0]?.includes(': ') ? own[0].split(': ')[0] : '';
		return !titled && head && own.every((text) => text.startsWith(`${head}: `)) ? head : '';
	});
	const texts = said.map((text, i) => {
		const head = heads[columns[i]];
		return head ? text.slice(head.length + 2) : text;
	});

	const ends = texts.filter((_, i) => columns[i] === count - 1);
	const others = texts.filter((_, i) => columns[i] !== count - 1);
	// The last names stand in one line, unless the others need that room.
	let whole = true;
	const rooms = (size: number) => {
		const longest = whole
			? Math.max(...ends.map((text) => measure(text, size)))
			: longestWord(ends, size, measure);
		const last = Math.round(Math.min(longest + 2, width * MOST));
		const step = (width - last - GAP - BAR) / (count - 1);
		return { last, step, middle: Math.floor(step - BAR - 2 * GAP) };
	};
	// Larger letters only as long as no word breaks inside.
	let size = Math.max(LABEL, flow.label?.fontSize ?? LABEL);
	const fits = () => {
		const { last, middle } = rooms(size);
		return longestWord(others, size, measure) <= middle && longestWord(ends, size, measure) <= last;
	};
	for (;;) {
		whole = true;
		if (fits()) break;
		whole = false;
		if (size === LABEL || fits()) break;
		size -= 1;
	}
	const { last, step, middle } = rooms(size);

	const lineHeight = Math.round(size * 1.2);
	const titles = heads.map((head, column) => {
		const room = column === count - 1 ? last + GAP + BAR : middle + BAR + GAP;
		return {
			text: brokenLines(head, room, size, (text, px) => measure(text, px) * 1.1),
			left: Math.round(column * step),
			top: 0,
			padding: 0,
			textStyle: { fontSize: size, lineHeight, fontWeight: 'bold' }
		};
	});
	const lines = Math.max(...titles.map(({ text }) => (text ? text.split('\n').length : 0)));
	// ECharts would break the lines itself, but it takes an accent for a letter as wide as a Chinese one.
	const names = new Map(
		flow.data.map((node: any, i: number) => [
			node.name,
			brokenLines(texts[i], columns[i] === count - 1 ? last : middle, size, measure)
		])
	);
	const roomy = {
		...flow,
		left: 0,
		right: last + GAP,
		// A title of the whole chart keeps the room that the chart gave it.
		top: titled && flow.top !== undefined ? flow.top : lines * lineHeight + 10,
		bottom: 10,
		nodeWidth: BAR,
		label: {
			...flow.label,
			fontSize: size,
			lineHeight,
			distance: GAP,
			formatter: (params: any) => names.get(params.name) ?? params.name
		}
	};
	return {
		...option,
		...(lines && { title: titles }),
		series: Array.isArray(option.series)
			? option.series.map((one: any) => (one === flow ? roomy : one))
			: roomy
	};
}

/** ECharts leaves the last names so much of the width. */
const USUAL = 0.2;

/** The same in a wider window: only when a last name is longer than the room that ECharts leaves it. All
 *  edges are named, so that the one option can take the place of the other when the chart gets another size. */
export function flowInWindow(option: any, width: number, drawn: Measure = drawnWidth): any {
	const [flow] = [option.series].flat();
	if (!width || !flow?.data?.length) return option;
	const columns = flowColumns(flow.data, flow.links ?? [], flow.nodeAlign);
	const last = Math.max(...columns);
	const format = flow.label?.formatter ?? ((params: any) => params.name);
	const size = flow.label?.fontSize ?? LABEL;
	const longest = Math.max(
		...flow.data.map((node: any, i: number) =>
			columns[i] === last ? drawn(String(format({ name: node.name, data: node })), size) * WIDER : 0
		)
	);
	if (longest + GAP > width * USUAL) return flowOption(option, width, drawn);
	const label = {
		...flow.label,
		fontSize: size,
		lineHeight: size,
		distance: GAP,
		formatter: format
	};
	return { ...option, series: [{ ...flow, left: '5%', right: `${USUAL * 100}%`, label }] };
}

/** The flow with so much space between its bars that no name lies on the next one, also when all bars are thin,
 *  and the height that this takes. The names have their lines already. */
export function flowSpace(flow: any): { flow: any; height: number } {
	const columns = flowColumns(flow.data, flow.links ?? [], flow.nodeAlign);
	const format = flow.label?.formatter ?? ((params: any) => params.name);
	const lineHeight = flow.label?.lineHeight ?? LABEL * 1.2;
	const lines = flow.data.map(
		(node: any) => String(format({ name: node.name, data: node })).split('\n').length
	);
	const counts = columns.map((column) => columns.filter((one) => one === column).length);
	const next = lines.filter((_: number, i: number) => counts[i] > 1);
	const nodeGap = Math.max(flow.nodeGap ?? 8, Math.ceil(Math.max(0, ...next) * lineHeight));
	// The first and the last name are higher than their bars.
	const edge = Math.ceil(((Math.max(...lines) - 1) * lineHeight) / 2);
	const top = flow.top + edge;
	const bottom = Math.max(flow.bottom, edge + 4);
	const most = Math.max(...counts);
	return {
		flow: { ...flow, nodeGap, top, bottom },
		height: top + bottom + (most - 1) * nodeGap + most * BAR
	};
}

/** The option of a chart with one flow, whose box grows when its names need more height than it has. */
export function flowInBox(option: any, box: HTMLElement): any {
	const [one] = [option.series].flat();
	if (!one?.data?.length) return option;
	const { flow, height } = flowSpace(one);
	box.style.minHeight = `${height}px`;
	return { ...option, series: [flow] };
}
