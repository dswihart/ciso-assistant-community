import { expect, it } from 'vitest';
import { namesBelow, numbersBelow, radarNames, treemapNames } from './chartNames';

const data = [
	{ name: 'Payment Card Information', value: 1 },
	{
		name: 'Phishing',
		children: [
			{ name: 'a', value: 2 },
			{ name: 'b', children: [{ value: 3 }] }
		]
	},
	{ name: 'Nothing', value: 0 }
];

const chart = (type: string) => ({ series: [{ type, data }] });
function box() {
	const parent = document.createElement('div');
	const container = document.createElement('div');
	parent.append(container, document.createElement('p'));
	const items = () => [...parent.querySelectorAll('ul li')].map((li) => li.textContent);
	return { parent, container, items };
}

it('takes the names of the first level, with the sum of their parts', () => {
	const names = [
		['Payment Card Information', 1],
		['Phishing', 5]
	];
	expect(treemapNames({ series: { type: 'treemap', data } })).toEqual(names);
	expect(
		treemapNames({ series: [{ type: 'treemap', data: [{ name: 'x', value: [4] }] }] })
	).toEqual([['x', 4]]);
	expect(treemapNames(undefined)).toEqual([]);
});

it('puts them right below the drawing, once, and takes them away', () => {
	const { parent, container, items } = box();
	namesBelow(container, chart('treemap'));
	namesBelow(container, chart('treemap'));
	expect(items()).toEqual(['Payment Card Information 1', 'Phishing 5']);
	expect(parent.querySelectorAll('ul').length).toBe(1);
	expect(container.nextElementSibling?.className).toBe('hidden');
	expect(container.style.getPropertyValue('--names')).toBe('2');
	namesBelow(container);
	expect(container.style.getPropertyValue('--names')).toBe('');
	expect(items()).toEqual([]);
	expect(parent.children.length).toBe(2);
});

it('leaves every other chart alone', () => {
	const { container, items } = box();
	namesBelow(container, chart('pie'));
	namesBelow(container, {});
	expect(items()).toEqual([]);
});

const radar = { indicator: [{ name: 'Phishing' }, { name: 'Denial of service' }] };

it('says below a radar which name each number has, once, and takes that away too', () => {
	const { container, items } = box();
	const names = radarNames({ series: [{ type: 'radar', data: [{ value: [2, 5] }] }] }, radar);
	numbersBelow(container, names);
	expect(items()).toEqual(['1. Phishing 2', '2. Denial of service 5']);
	expect(container.nextElementSibling?.className).toBe('hidden');
	namesBelow(container);
	expect(items()).toEqual([]);
});

it('leaves the numbers out for a radar with several lines', () => {
	const series = [{ type: 'radar', data: [{ value: [2, 5] }, { value: [1, 1] }] }];
	expect(radarNames({ series }, radar)).toEqual([
		['Phishing', undefined],
		['Denial of service', undefined]
	]);
});
