/**
 * Has a row room for a column of 18rem beside its text? Asks the row, not the window: with large text
 * a tablet held sideways is a wide window with narrow rows. At the usual size 36rem are 576px.
 */
export function fitsBeside(rowWidth: number): boolean {
	const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
	return rowWidth >= 36 * rem;
}
