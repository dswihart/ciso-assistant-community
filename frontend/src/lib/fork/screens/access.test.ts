import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/lib/fork/screens/access.css', 'utf8');
const theme = css.slice(css.indexOf('@theme'), css.indexOf('@layer base'));
const lightBox = css.slice(css.indexOf('@layer base'), css.indexOf('/* An icon drawn'));

describe('text in a box that stays light in dark mode', () => {
	const inks = [...theme.matchAll(/(--color-ink-[a-z]+): light-dark\((oklch\([^)]*\)),/g)];

	it('finds the inks of the theme', () => {
		expect(inks.length).toBeGreaterThan(20);
	});

	// The browser works out a custom property where it is set. Set at the top only, it stays dark-mode
	// ink inside the box, however the box sets its colour scheme.
	it.each(inks.map(([, name, light]) => [name, light]))('%s has its light value', (name, light) => {
		expect(lightBox).toContain(`${name}: ${light};`);
	});
});

describe('a message at the top', () => {
	it('is centred with the width of its card', () => {
		const card = readFileSync('src/lib/components/Toast/ToastCard.svelte', 'utf8');
		const width = /w-\[(min\([^\]]+\))\]/
			.exec(card)?.[1]
			.replace('-2rem', ' - 2rem')
			.replace(',', ', ');
		expect(css).toContain(`[data-x-position='center'] {\n\t--width: ${width} !important;`);
	});
});
