/**
 * The yearly cost of a control as text, with its currency. Empty when there is no cost.
 *
 * In English it reads as the server writes it on the page of the control (`format_currency` in
 * core/utils.py). A language that puts the sign behind the number does so with every currency.
 */

// Any other sign stands in front, with a space.
const BEHIND = ['€', 'SEK', 'NOK', 'DKK', 'PLN', '₴', 'XPF'];
const CLOSE_IN_FRONT = ['$', '£', '¥', 'CN¥', '₹', '₩', 'A$', 'NZ$', 'S$', '₺', 'NT$', '฿', 'MYR'];
/** Keeps the number and its sign in one line. */
const SPACE = '\u00a0';

function signStandsBehind(locale: string): boolean {
	const parts = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' }).formatToParts(
		1
	);
	return parts.findIndex(({ type }) => type === 'currency') > 0;
}

export function annualCost(amount: unknown, currency: string, locale: string): string {
	const value = Number(amount);
	if (!value) return '';
	const number = new Intl.NumberFormat(locale, {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2
	}).format(value);
	if (BEHIND.includes(currency) || signStandsBehind(locale)) return number + SPACE + currency;
	return currency + (CLOSE_IN_FRONT.includes(currency) ? '' : SPACE) + number;
}
