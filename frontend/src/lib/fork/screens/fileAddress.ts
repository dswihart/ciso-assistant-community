const PARTS = 'export|download|dump-db|saml|api';

/**
 * The page that a file belongs to: that of its record, or the list. The sign-in leads there, and not to
 * the file itself: a browser only saves most files, and the sign-in would stay on the screen.
 */
export const pageOfFile = (path: string): string =>
	path
		.replace(/^\/data-breaches\/notification\//, '/data-breaches/')
		.replace(/(\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}(\/read(?=\/))?)\/.*$/i, '$1')
		.replace(new RegExp(`(.)/(${PARTS})(/.*)?$`), '$1');

const MARK = '#file=';

/** The address of that page, with the file that was asked for behind the mark. */
export function pageWithFile({ pathname, search }: URL): string {
	const home = pageOfFile(pathname);
	const file = home === pathname ? '' : MARK + encodeURIComponent(pathname + search);
	return home + search + file;
}

/**
 * The file that this address of a page names. It counts only when it is on the same site and belongs to this
 * very page. Any other address is left alone.
 */
export function fileOf(address: URL): string | undefined {
	if (!address.hash.startsWith(MARK)) return;
	try {
		const file = new URL(decodeURIComponent(address.hash.slice(MARK.length)), address.origin);
		const isOurs = file.origin === address.origin && file.pathname !== address.pathname;
		// With the site in front: a path alone could name another one.
		if (isOurs && pageOfFile(file.pathname) === address.pathname) return file.href;
	} catch {
		// Not an address.
	}
}
