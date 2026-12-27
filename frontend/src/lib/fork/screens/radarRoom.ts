/**
 * Room for the names around a radar on a phone. ECharts draws the circle and puts each name beside the
 * end of its line, also when the drawing ends there. Here the lines of each name get the width that is
 * left beside the circle. If that is too little, the circle gets smaller first and then the names, a bit.
 * If they still have no room, numbers stand around the circle, and ./chartNames.ts says below the drawing
 * which name each number has.
 */
import { LABEL } from './chartText.js';
import { brokenLines, drawnWidth } from './chartRoom.js';

/** Between the circle and a name, in px. The one of ECharts is 15. */
const GAP = 10;
/** Height of a line, as a share of the size of the text. */
const LINE = 1.2;
/** Radius of the circle, as a share of the most that the box has room for. */
const CIRCLES = [1, 0.9, 0.8, 0.7, 0.6];

interface Box {
	left: number;
	right: number;
	top: number;
	bottom: number;
}
interface Radar {
	width: number;
	height: number;
	names: unknown[];
	/** Size of the names as wanted. */
	size: number;
	/** Largest radius and the centre, as shares of the box. */
	radius?: number;
	middle?: number;
}
export interface RadarRoom {
	radius: number;
	size: number;
	gap: number;
	lines: string[];
}

const apart = (a: Box, b: Box) =>
	a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;

/** The names in lines, and the room that each takes. The first stands above, the others go on to the left. */
function placed(r: Radar, radius: number, size: number): { lines: string[]; boxes: Box[] } {
	const [x, y] = [r.width / 2, r.height * (r.middle ?? 0.5)];
	const lines: string[] = [];
	const boxes = r.names.map((name, i) => {
		const angle = Math.PI / 2 + (i * 2 * Math.PI) / r.names.length;
		const side = Math.abs(Math.cos(angle)) < 1e-3 ? 0 : Math.sign(Math.cos(angle));
		const from = x + (radius + GAP) * Math.cos(angle);
		const at = y - (radius + GAP) * Math.sin(angle);
		const room = side ? (side > 0 ? r.width - from : from) - 2 : r.width * 0.6;
		const text = brokenLines(name, Math.max(size, room), size, drawnWidth);
		lines.push(text);
		const width = Math.max(...text.split('\n').map((line) => drawnWidth(line, size)));
		const height = text.split('\n').length * size * LINE;
		// Beside the end of the line, or above and below it.
		const left = side > 0 ? from : side < 0 ? from - width : from - width / 2;
		const top = side ? at - height / 2 : at < y ? at - height : at;
		return { left, right: left + width, top, bottom: top + height };
	});
	return { lines, boxes };
}

/** The largest names, and with them the largest circle, that lie whole and apart from each other. Nothing
 *  when there is no such place for them. */
export function radarRoom(r: Radar): RadarRoom | undefined {
	const most = (Math.min(r.width, r.height) / 2) * (r.radius ?? 0.5);
	const whole = (lines: string[]) =>
		lines.every((text, i) => text.replaceAll('\n', ' ') === words(r.names[i]));
	const inside = (box: Box) =>
		box.left >= 0 && box.right <= r.width && box.top >= 0 && box.bottom <= r.height;
	for (let size = Math.round(r.size); size >= Math.max(LABEL, r.size * 0.8); size -= 1)
		for (const share of CIRCLES) {
			const radius = Math.round(most * share);
			const { lines, boxes } = placed(r, radius, size);
			const free = boxes.every(
				(box, i) => inside(box) && boxes.slice(i + 1).every((other) => apart(box, other))
			);
			if (free && whole(lines)) return { radius, size, gap: GAP, lines };
		}
}

/** The names on one line each. */
const words = (name: unknown): string =>
	String(name ?? '')
		.split(/\s+/)
		.filter(Boolean)
		.join(' ');
