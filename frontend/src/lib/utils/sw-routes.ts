/**
 * Deny-list for the service worker (src/service-worker.ts).
 *
 * `shouldBypass` returning true means the service worker must NOT call
 * `respondWith` for the request: the browser handles it natively, nothing is
 * ever read from or written to a cache. Everything that is authenticated,
 * mutating, streamed, downloaded or server-rendered per user belongs here.
 *
 * Matching rules (documented because they are security relevant):
 * - Path prefixes match on whole segments: `/api` and `/api/x` match,
 *   `/apiary` and `/login-help` do not (no such page routes exist; matching
 *   them would only lose the offline fallback, never leak data).
 * - The pathname is percent-decoded, lower-cased and has repeated slashes
 *   collapsed before matching, so `/%61pi/x`, `//api/x` and `/API/x` bypass.
 * - Trailing slashes are irrelevant.
 * - A malformed percent-encoding bypasses (fail closed).
 */

/** Pages and endpoints that must never be touched, matched as a path prefix. */
const BYPASS_PREFIXES = [
	'/api',
	'/fe-api',
	'/mcp',
	'/login',
	'/logout',
	'/sso',
	'/password-reset',
	'/first-connexion',
	'/reauthenticate',
	'/setup-mfa',
	'/trust',
	'/select-options',
	// Backend auth (allauth) and OIDC/SAML endpoints proxied under these roots.
	'/_allauth',
	'/accounts'
];

/**
 * Path segments of SvelteKit `+server.ts` download/export endpoints
 * (grep `src/routes/**\/+server.ts`): files, exports, dumps, certificates.
 * A navigation to these streams a download, so the service worker stays out.
 */
const BYPASS_SEGMENTS = new Set([
	'export',
	'export-yaml',
	'download',
	'download-cert',
	'dump-db',
	'excel-template',
	'attachment',
	'file',
	'pdf',
	'report'
]);

export type SwRequestLike = {
	method: string;
	headers: Pick<Headers, 'get'>;
	mode?: string;
};

function normalisedPath(pathname: string): string | null {
	let decoded: string;
	try {
		decoded = decodeURIComponent(pathname);
	} catch {
		return null;
	}
	return decoded.toLowerCase().replace(/\/{2,}/g, '/');
}

function hasDataJson(value: string): boolean {
	if (value.toLowerCase().includes('__data.json')) return true;
	try {
		return decodeURIComponent(value).toLowerCase().includes('__data.json');
	} catch {
		return true;
	}
}

export function shouldBypass(
	url: URL,
	request: SwRequestLike,
	origin: string = globalThis.location?.origin
): boolean {
	if (request.method.toUpperCase() !== 'GET') return true;
	if (url.protocol !== 'http:' && url.protocol !== 'https:') return true;
	if (origin === undefined || url.origin !== origin) return true;
	if (request.headers.get('authorization') !== null) return true;
	if (request.headers.get('range') !== null) return true;
	if ((request.headers.get('accept') ?? '').toLowerCase().includes('text/event-stream')) {
		return true;
	}

	if (hasDataJson(url.pathname) || hasDataJson(url.search)) return true;

	const path = normalisedPath(url.pathname);
	if (path === null) return true;

	for (const prefix of BYPASS_PREFIXES) {
		if (path === prefix || path.startsWith(prefix + '/')) return true;
	}
	for (const segment of path.split('/')) {
		if (BYPASS_SEGMENTS.has(segment)) return true;
	}
	return false;
}
