import { expect, it } from 'vitest';
import { namesBelow, treemapNames } from './chartNames';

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
