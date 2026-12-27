/**
 * The rings of the applied controls: function, category, priority and state, from the inside out. The
 * drawing has room for few names. So below xl (80rem), and on a tablet of any size, a name stands in it
 * only where it fits, and ./ControlRingsList.svelte says all of them as text below it. A mouse shows the
 * names of a part.
 */
import { m } from '#paraglide/messages.js';
import { safeTranslate } from '#lib/utils/i18n.js';
import { LABEL, labelScale } from './chartText.js';
import { drawnWidth } from './chartRoom.js';

export interface RingNode {
	name: string;
	value?: number;
	children?: RingNode[];
	itemStyle?: { color?: string };
}

/** The server sends these names in English and has no key for them. */
const WITHOUT: Record<string, () => string> = {
	'No CSF Function': m.forkNoFunction,
	'No Category': m.roToRadarNoCategory,
	'No Priority': m.forkNoPriority,
	'No Status': m.noStatus
};

export const ringName = (name: string): string => WITHOUT[name]?.() ?? safeTranslate(name);

/** Where the list stands below the rings. ./ControlRingsList.svelte asks the same. */
export const LISTED = 'screen and (width < 80rem), screen and (hover: none) and (pointer: coarse)';

export const ringsListed = (): boolean => window.matchMedia?.(LISTED).matches ?? false;

/** The data with translated names. */
export const withRingNames = (nodes: RingNode[]): RingNode[] =>
	nodes.map((node) => ({
		...node,
		name: ringName(node.name),
		...(node.children && { children: withRingNames(node.children) })
	}));

/** Inner and outer edge of each ring, as a share of the radius. The inner ones are wide enough for the
 *  name of a function that points outwards. */
export const RINGS: [number, number][] = [
	[0.12, 0.46],
	[0.46, 0.68],
	[0.68, 0.86],
	[0.86, 0.98]
];

/** ECharts leaves a label out when its part of the ring is narrower than `minAngle`, in degrees. */
interface RingLabel {
	show: boolean;
	rotate?: 'radial' | 'tangential';
	minAngle?: number;
}

/** How a name can stand in a ring with these edges in px, and how wide its part has to be for that. */
export function ringLabel(name: string, [from, to]: number[], size: number): RingLabel {
	const depth = to - from;
	const middle = (from + to) / 2;
	const width = drawnWidth(name, size, 'bold') + 4;
	const height = size + 2;
	const angle = (length: number, radius: number) =>
		length < 2 * radius ? Math.ceil((Math.asin(length / 2 / radius) * 360) / Math.PI) : 360;
	const ways: RingLabel[] = [];
	// Along the ring. A straight name leaves the round ring by `bend`.
	const bend = width ** 2 / (8 * middle);
	if (height + bend <= depth)
		ways.push({ show: true, rotate: 'tangential', minAngle: angle(width, middle) });
	// From the inside out. Its inner end has the least room.
	if (width <= depth)
		ways.push({ show: true, rotate: 'radial', minAngle: angle(height, middle - width / 2) });
	return ways.sort((a, b) => a.minAngle! - b.minAngle!)[0] ?? { show: false };
}

/** The data with a label for each part that fits into a drawing with this radius in px. */
export function withRingLabels(
	nodes: RingNode[],
	radius: number,
	size = LABEL * labelScale(),
	level = 0
): (RingNode & { label: RingLabel })[] {
	const ring = (RINGS[level] ?? RINGS[RINGS.length - 1]).map((share) => share * radius);
	return nodes.map((node) => {
		const name = ringName(node.name);
		return {
			...node,
			name,
			label: ringLabel(name, ring, size),
			...(node.children && {
				children: withRingLabels(node.children, radius, size, level + 1)
			})
		};
	});
}

/** The largest first, as ECharts draws them. */
export const bySize = (nodes: RingNode[] = []): RingNode[] =>
	[...nodes].sort((a, b) => (b.value ?? 0) - (a.value ?? 0));

/** P1 to P4, then the controls without a priority. */
export const byPriority = (nodes: RingNode[] = []): RingNode[] =>
	[...nodes].sort(
		(a, b) => Number(a.name in WITHOUT) - Number(b.name in WITHOUT) || a.name.localeCompare(b.name)
	);

/** The controls of a function for each priority, whatever their category is. */
export function priorities(node: RingNode): RingNode[] {
	const sums = new Map<string, number>();
	for (const category of node.children ?? [])
		for (const { name, value = 0 } of category.children ?? [])
			sums.set(name, (sums.get(name) ?? 0) + value);
	return byPriority([...sums].map(([name, value]) => ({ name, value })));
}
