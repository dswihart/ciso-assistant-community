/** The page of the record behind an edit page: the address without the "/edit" at its end. On every
 *  other page there is none, so a form in a dialog stays where it is. */
export function recordPage(pathname: string): string {
	return pathname.endsWith('/edit') ? pathname.slice(0, -'/edit'.length) : '';
}
