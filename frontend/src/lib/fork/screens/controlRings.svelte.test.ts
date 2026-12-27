import { mount, unmount } from 'svelte';
import { expect, it } from 'vitest';
import ControlRingsList from './ControlRingsList.svelte';
import { readFileSync } from 'node:fs';
import {
	LISTED,
	RINGS,
	byPriority,
	priorities,
	ringLabel,
	ringName,
	withRingLabels,
	withRingNames
} from './controlRings';

const part = (name: string, children: any[] | number): any =>
	typeof children === 'number'
		? { name, value: children }
		: { name, children, value: children.reduce((sum, child) => sum + child.value, 0) };
const data = [
	part('No CSF Function', [part('No Category', [part('No Priority', [part('No Status', 1)])])]),
	part('Protect', [
		part('Technical', [
			part('No Priority', [part('Active', 1)]),
			part('P2', [part('To do', 1), part('Active', 3)]),
			part('P1', [part('In progress', 2)])
		]),
		part('Policy', [part('P1', [part('Active', 1)])])
	])
];

it('has words for a control without a function, category, priority or state', () => {
	const names = ['No CSF Function', 'No Category', 'No Priority', 'No Status', 'P1', 'Technical'];
	expect(names.map(ringName)).toEqual([
		'No function',
		'No category',
		'No priority',
		'No status',
		'P1',
		'Technical'
	]);
});

it('adds the priorities of all categories, P1 first and those without one last', () => {
	expect(priorities(data[1])).toEqual([
		{ name: 'P1', value: 3 },
		{ name: 'P2', value: 4 },
		{ name: 'No Priority', value: 1 }
	]);
	expect(byPriority(undefined)).toEqual([]);
});

it('shows a name only where the ring and its part have room for it', () => {
	const radius = 143;
	const ring = (level: number) => RINGS[level].map((share) => share * radius);
	expect(ringLabel('Protect', ring(0), 12)).toMatchObject({ show: true });
	expect(ringLabel('Technical', ring(1), 12)).toMatchObject({ show: true, rotate: 'tangential' });
	// A priority is short: a narrow part is enough.
	const priority = ringLabel('P1', ring(2), 12);
	expect(priority.show).toBe(true);
	expect(priority.minAngle).toBeLessThan(15);
	// The part has to be wider for a longer name and for larger text.
	const active = ringLabel('Active', ring(3), 12);
	expect(ringLabel('Inactive', ring(3), 12).minAngle).toBeGreaterThan(active.minAngle!);
	expect(ringLabel('Active', ring(3), 18)).toEqual({ show: false });
	expect(ringLabel('A name that is much longer than its ring', ring(1), 12).show).toBe(false);
});

it('gives each part its label and its translated name, and leaves the data as it is', () => {
	const before = structuredClone(data);
	const [none] = withRingLabels(data, 143, 12);
	expect(none.name).toBe('No function');
	expect(none.children?.[0]).toMatchObject({ name: 'No category', label: { show: true } });
	expect(data).toEqual(before);
});

it('names every part in the chosen language, also where there is no list', () => {
	const [none] = withRingNames(data);
	expect(none.name).toBe('No function');
	expect(none.children?.[0].children?.[0].name).toBe('No priority');
	const chart = readFileSync('src/lib/components/Chart/SunburstChart.svelte', 'utf8');
	expect(chart).toContain('data: withRingNames(translatedData)');
	expect(chart).toContain('if (ringsListed()) {');
});

it('shows the list where the drawing leaves names out', () => {
	const list = readFileSync('src/lib/fork/screens/ControlRingsList.svelte', 'utf8');
	expect(list).toContain(`@media ${LISTED} {`);
	expect(LISTED).toContain('(width < 80rem)');
	expect(LISTED).toContain('(pointer: coarse)');
});

it('says every number as text, the largest function first', () => {
	const target = document.createElement('div');
	const list = mount(ControlRingsList, { target, props: { data } });
	const text = (one: Element | null) => one?.textContent?.replace(/\s+/g, ' ').trim();
	const [protect, none] = target.querySelectorAll('details');
	expect(text(protect.querySelector('summary'))).toBe('Protect 8 P1 3 P2 4 No priority 1');
	expect(text(none.querySelector('summary'))).toBe('No function 1 No priority 1');
	expect([...protect.querySelectorAll('.priority')].map(text)).toEqual([
		'P1 2 In progress 2',
		'P2 4 Active 3 To do 1',
		'No priority 1 Active 1',
		'P1 1 Active 1'
	]);
	unmount(list);
});
