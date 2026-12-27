/**
 * The server keeps some lists of rating levels for an hour, each under its whole address. After a
 * change of the risk matrix it goes on giving the old levels. An address that was not used before
 * always gets the present ones.
 */
export function freshRatings(address: string): string {
	const url = new URL(address);
	url.searchParams.set('now', String(Date.now()));
	return url.href;
}
