/** A graph of nodes whose names stand to the right of them. ECharts puts the nodes where the forces
 *  leave them, also outside of the drawing, and cuts a name at its edge. */

/** Longest name beside a node, in px. The tooltip has the whole name. */
export const NAME = 240;
/** Half a node, and the gap to its name. */
const NODE = 12;

interface Spot {
	x: number;
	y: number;
	/** Width of the name beside the node. A name keeps its size when the graph gets smaller. */
	name?: number;
}

interface Box {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** The largest zoom, up to `most`, at which all nodes and names lie in the box, and the way to its
 *  middle: first zoom around the middle of the box, then move by `dx` and `dy`. */
export function fitGraph(
	spots: Spot[],
	box: Box,
	most = 1
): { zoom: number; dx: number; dy: number } {
	const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	for (let zoom = most; ; zoom *= 0.95) {
		const x = spots.map((s) => middle.x + (s.x - middle.x) * zoom);
		const y = spots.map((s) => middle.y + (s.y - middle.y) * zoom);
		const left = Math.min(...x) - NODE;
		const right = Math.max(...x.map((at, i) => at + NODE + (spots[i].name ?? 0)));
		const top = Math.min(...y) - NODE;
		const bottom = Math.max(...y) + NODE;
		const fits = right - left <= box.width && bottom - top <= box.height;
		if (fits || zoom < most / 10)
			return { zoom, dx: middle.x - (left + right) / 2, dy: middle.y - (top + bottom) / 2 };
	}
}

/** Moves the first graph of a chart into its box. Its nodes have to stand still. `nameWidth` gives
 *  the width of the name of a node, or 0 without names. */
export function showWholeGraph(chart: any, nameWidth: (name: string) => number): void {
	const series = chart.getModel().getSeriesByIndex(0);
	const box = series?.coordinateSystem?.getViewRect?.();
	const data = series?.getData();
	if (!box || !data?.count()) return;
	const spots: Spot[] = [];
	for (let i = 0; i < data.count(); i++) {
		const [x, y] = chart.convertToPixel({ seriesIndex: 0 }, data.getItemLayout(i)) ?? [];
		if (Number.isFinite(x) && Number.isFinite(y))
			spots.push({ x, y, name: nameWidth(data.getName(i)) });
	}
	if (!spots.length) return;
	const { zoom, dx, dy } = fitGraph(spots, box, 1 / (series.get('zoom') || 1));
	const move = { type: 'graphRoam', seriesIndex: 0 };
	chart.dispatchAction({ ...move, dx, dy });
	chart.dispatchAction({
		...move,
		zoom,
		originX: box.x + box.width / 2 + dx,
		originY: box.y + box.height / 2 + dy
	});
}
