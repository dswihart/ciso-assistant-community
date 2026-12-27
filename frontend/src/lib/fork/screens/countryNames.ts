/** The server keeps countries as two letters, and sends their names in English only. */

export function countryName(code: string, locale: string): string {
	try {
		return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
	} catch {
		return code;
	}
}

/** The fields of the server that hold a country. */
export const isCountryField = (field: string): boolean =>
	field === 'country' || field === 'governing_law_country';

/** The choices of a country field with names in the language of the person, sorted by name. */
export function countryOptions<T extends { label: string; value: string | number }>(
	options: T[] | undefined,
	locale: string
): T[] {
	const names = new Intl.DisplayNames([locale], { type: 'region', fallback: 'none' });
	const named = (option: T): string => {
		try {
			return names.of(String(option.value)) ?? option.label;
		} catch {
			return option.label;
		}
	};
	return (options ?? [])
		.map((option) => ({ ...option, label: named(option) }))
		.sort((a, b) => a.label.localeCompare(b.label, locale));
}
