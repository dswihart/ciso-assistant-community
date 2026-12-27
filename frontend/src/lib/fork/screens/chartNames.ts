/**
 * The names of a treemap once more, as a list below it, on a phone or a small tablet. A small tile
 * cuts its name or its number, and a drawing does not grow as far as the text of the browser does.
 * The look of the list and the height of the drawing beside it are in large-text.css.
 *
 * A radar has a list when there is no room for its names (radarRoom.ts). Then numbers stand in the drawing.
 * So has a flow whose names are smaller than the text (flowRoom.ts).
 */

/** The parts of ECharts that are used here. */
interface Part {
	type?: string;
	name?: string;
	value?: number | number[];
	children?: Part[];
	data?: Part[];
}
type Option = { series?: Part | Part[] };

/** ECharts shows the sum of the parts when a part has no number of its own. */
function total(node: Part): number {
	const own = Number([node.value].flat()[0] ?? NaN);
	if (!Number.isNaN(own)) return own;
	return (node.children ?? []).reduce((sum, child) => sum + total(child), 0);
}

/** The first level of the treemap: what is in the drawing before somebody opens a part. */
export function treemapNames(option?: Option): [string, number][] {
	const series = [option?.series].flat().find((one) => one?.type === 'treemap');
	return (series?.data ?? [])
		.map((node): [string, number] => [node.name ?? '', total(node)])
		.filter(([name, count]) => name && count > 0);
}

/** The names around a radar with their numbers. A radar with several lines has no single number. */
export function radarNames(option: Option, radar: any): [string, number?][] {
	const drawn = [option.series].flat().flatMap((one) => (one?.type === 'radar' && one.data) || []);
	const values = drawn.length === 1 ? [drawn[0].value].flat() : [];
	return (radar.indicator ?? []).map((one: any, i: number) => [one?.name ?? '', values[i]]);
}

/** Puts the names after a radar that has the numbers 1, 2, 3 around its circle. */
export const numbersBelow = (container: HTMLElement, names: [string, number?][]): void =>
	listBelow(
		container,
		names.map(([name, value], i) => [`${i + 1}. ${name}`, value])
	);

/** Puts names after a drawing that keeps its height. */
export function listBelow(container: HTMLElement, names: [string, number?][]): void {
	const list = document.createElement('ul');
	list.dataset.radarNames = '';
	list.className = 'hidden';
	for (const [name, value] of names) add(list, `${name} `, value);
	container.after(list);
}

function add(list: HTMLElement, text: string, value?: number): void {
	const item = document.createElement('li');
	item.append(text);
	if (value !== undefined) {
		const number = document.createElement('strong');
		number.textContent = String(value);
		item.append(number);
	}
	list.append(item);
}

/**
 * Puts the list after the drawing. Call it before ECharts measures the room: the height follows from
 * the number of names. Without an option the list goes away.
 */
export function namesBelow(container: HTMLElement, option?: Option): void {
	const old = container.nextElementSibling;
	if (old?.matches('[data-chart-names], [data-radar-names]')) old.remove();
	container.style.removeProperty('--names');
	const names = treemapNames(option);
	if (!names.length) return;
	container.style.setProperty('--names', String(names.length));
	const list = document.createElement('ul');
	list.dataset.chartNames = '';
	// Only large-text.css shows it, so it is never on paper.
	list.className = 'hidden';
	for (const [name, value] of names) add(list, `${name} `, value);
	container.after(list);
}
