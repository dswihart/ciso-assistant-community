// A picker on a page with many records changes one list of links. Its form holds the whole record
// as it was when the page was loaded, so only that list may be sent.

/** The part of the form that this save is about. Without `field` in the address, all of it. */
export function onlyField(url: URL, values: Record<string, unknown>): Record<string, unknown> {
	const field = url.searchParams.get('field');
	return field && field in values ? { [field]: values[field] } : values;
}

/** The links as they are stored now. A picker that starts from an old list would drop new ones. */
export async function storedLinks(id: string, field: string): Promise<string[] | undefined> {
	try {
		const response = await fetch(`/requirement-assessments/${id}/object`);
		const links = response.ok ? (await response.json())[field] : undefined;
		return Array.isArray(links) ? links.map(String) : undefined;
	} catch {
		return undefined;
	}
}
