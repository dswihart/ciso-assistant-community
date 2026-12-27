/** The settings page keeps currencies as signs, with their names in English. */

const CODES: Record<string, string> = {
	'€': 'EUR',
	$: 'USD',
	'£': 'GBP',
	'¥': 'JPY',
	'CN¥': 'CNY',
	'₹': 'INR',
	'₩': 'KRW',
	C$: 'CAD',
	A$: 'AUD',
	NZ$: 'NZD',
	S$: 'SGD',
	HK$: 'HKD',
	R$: 'BRL',
	MX$: 'MXN',
	'₺': 'TRY',
	NT$: 'TWD',
	'฿': 'THB',
	'₴': 'UAH'
};

/** The name of a currency in the language of the person. English keeps the words of the page. */
export function currencyLabel(
	currency: { label: string; value: string | number },
	locale: string
): string {
	if (locale === 'en') return currency.label;
	const sign = String(currency.value);
	try {
		const name = new Intl.DisplayNames([locale], { type: 'currency', fallback: 'none' }).of(
			CODES[sign] ?? sign
		);
		return name
			? `${name.charAt(0).toLocaleUpperCase(locale)}${name.slice(1)} (${sign})`
			: currency.label;
	} catch {
		return currency.label;
	}
}
