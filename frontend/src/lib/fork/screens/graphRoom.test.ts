import { expect, it, vi } from 'vitest';
import { fitGraph, showWholeGraph } from './graphRoom';

const box = { x: 170, y: 20, width: 800, height: 400 };

/** Where a spot stands after the zoom around the middle of the box and the move. */
function after(spot: { x: number; y: number }, fit: ReturnType<typeof fitGraph>) {
	const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
	return { x: cx + (spot.x - cx) * fit.zoom + fit.dx, y: cy + (spot.y - cy) * fit.zoom + fit.dy };
}

it('brings nodes and names from outside into the box', () => {
	const spots = [
		{ x: -40, y: 200, name: 100 },
		{ x: 960, y: 300, name: 160 },
		{ x: 500, y: 700, name: 20 }
	];
	const fit = fitGraph(spots, box);
	expect(fit.zoom).toBeLessThan(1);
	for (const spot of spots) {
		const at = after(spot, fit);
		expect(at.x - 12).toBeGreaterThanOrEqual(box.x);
		expect(at.x + 12 + spot.name).toBeLessThanOrEqual(box.x + box.width);
		expect(at.y - 12).toBeGreaterThanOrEqual(box.y);
		expect(at.y + 12).toBeLessThanOrEqual(box.y + box.height);
	}
});

it('does not enlarge a small graph, and goes back to full size in a larger window', () => {
	const spots = [{ x: 560, y: 220 }];
	expect(fitGraph(spots, box).zoom).toBe(1);
	expect(fitGraph(spots, box, 2).zoom).toBe(2);
});

it('comes to an end when a name is wider than the box', () => {
	expect(fitGraph([{ x: 500, y: 200, name: 900 }], box).zoom).toBeLessThan(0.11);
});

it('moves the graph with the actions of the chart', () => {
	const places = [
		[900, 100],
		[1200, 300]
	];
	const chart = {
		getModel: () => ({
			getSeriesByIndex: () => ({
				coordinateSystem: { getViewRect: () => box },
				get: () => 1,
				getData: () => ({
					count: () => places.length,
					getItemLayout: (i: number) => places[i],
					getName: (i: number) => `name ${i}`
				})
			})
		}),
		convertToPixel: (_: unknown, place: number[]) => place,
		dispatchAction: vi.fn()
	};
	showWholeGraph(chart, () => 100);
	const [[move], [zoom]] = chart.dispatchAction.mock.calls;
	expect(move).toMatchObject({ type: 'graphRoam', dx: expect.any(Number), dy: expect.any(Number) });
	expect(zoom).toMatchObject({ type: 'graphRoam', zoom: 1 });
	expect(places[1][0] + move.dx + 112).toBeLessThanOrEqual(box.x + box.width);
	expect(places[0][0] + move.dx - 12).toBeGreaterThanOrEqual(box.x);
});
