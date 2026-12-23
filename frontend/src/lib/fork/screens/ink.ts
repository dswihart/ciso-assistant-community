/** Relative luminance (WCAG) of a #rrggbb colour, or null when it is something else. */
function luminance(hex: string): number | null {
	const match = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex);
	if (!match) return null;
	const [r, g, b] = match.slice(1).map((part) => {
		const value = parseInt(part, 16) / 255;
		return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Whether white text on this colour is strong enough (4.5:1). When it is not, black text always is.
 */
export function whiteTextFits(hex: string): boolean {
	const l = luminance(hex);
	return l !== null && 1.05 / (l + 0.05) >= 4.5;
}

/** The text colour for a filled badge or button. */
export const inkOn = (hex: string): string => (whiteTextFits(hex) ? '#ffffff' : '#0a0a0a');
