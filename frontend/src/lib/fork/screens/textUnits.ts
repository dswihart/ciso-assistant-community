/**
 * Text sizes in px do not follow the font size of the browser. Several hundred places set one, such as
 * `text-[10px]`. This step of the build turns each into rem. At the usual font size of 16px the
 * result is the same.
 *
 * The same for the width of the window in `@media`. The breakpoints of Tailwind are in rem, so with a
 * font size of 24px the narrow layout starts below 1536px. A rule written with 1023px would not come
 * along, and half of that layout would be missing.
 */
const TEXT = new Set(['font-size', 'line-height', 'font']);

export function toRem(value: string): string {
	return value.replace(/(?<![\w.-])(\d*\.?\d+)px\b/g, (_, px) => `${+(px / 16).toFixed(5)}rem`);
}

/** `(max-width: 1023.98px)` becomes `(max-width: 63.99875rem)`. A height stays as it is. */
export function widthsToRem(query: string): string {
	return query.replace(/\([^()]*\bwidth\b[^()]*\)/g, toRem);
}

interface Declaration {
	prop: string;
	value: string;
}

export const textUnits = {
	postcssPlugin: 'text-units',
	Declaration(declaration: Declaration) {
		if (!TEXT.has(declaration.prop) || !declaration.value.includes('px')) return;
		const value = toRem(declaration.value);
		if (value !== declaration.value) declaration.value = value;
	},
	AtRule: {
		media(rule: { params: string }) {
			const params = widthsToRem(rule.params);
			if (params !== rule.params) rule.params = params;
		}
	}
};
