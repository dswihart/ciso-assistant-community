/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

/**
 * CISO Assistant service worker (SvelteKit native, auto-registered).
 *
 * Deliberately minimal and safe for an authenticated GRC app:
 * - Precaches only the immutable build assets, offline.html, manifest, icons.
 * - Cache-first ONLY for those precached build assets.
 * - Navigations are network-only; offline.html is served when the network fails.
 * - Never `cache.put`s a runtime response. API, data and auth traffic is never
 *   intercepted (see shouldBypass in #lib/utils/sw-routes).
 * - A new worker waits until every tab closes. It only takes over early when a
 *   page posts `{ type: 'SKIP_WAITING' }`; there is no automatic skipWaiting so
 *   a deploy can never swap code under a user who is filling a form.
 */
import { immutable } from '$app/manifest';
import { shouldBypass } from '#lib/utils/sw-routes';

const sw = self as unknown as ServiceWorkerGlobalScope;

const CACHE_PREFIX = 'ciso-sw-';
const OFFLINE_URL = '/offline.html';
const STATIC_PRECACHE = [
	OFFLINE_URL,
	'/manifest.webmanifest',
	'/icons/icon-192.png',
	'/icons/icon-512.png',
	'/icons/icon-512-maskable.png',
	'/icons/apple-touch-icon.png'
];

// `immutable` paths are content-hashed `_app/immutable/*` files relative to the
// base path (this app is served from `/`). Empty in dev.
const build = immutable.map(({ path }) => (path.startsWith('/') ? path : `/${path}`));
const PRECACHE = [...build, ...STATIC_PRECACHE];
const BUILD_PATHS = new Set<string>(build);

// The removed `$service-worker` `version` is replaced by a hash of the build
// file names: it changes whenever any hashed asset changes, so old caches die.
function hash(input: string): string {
	let h = 5381;
	for (let i = 0; i < input.length; i++) h = ((h << 5) + h + input.charCodeAt(i)) | 0;
	return (h >>> 0).toString(36);
}
const CACHE = `${CACHE_PREFIX}${hash([...build].sort().join('\n'))}`;

sw.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(CACHE)
			.then((cache) => cache.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' }))))
	);
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			for (const key of await caches.keys()) {
				if (key.startsWith(CACHE_PREFIX) && key !== CACHE) await caches.delete(key);
			}
			await sw.clients.claim();
		})()
	);
});

sw.addEventListener('message', (event) => {
	if (event.data && event.data.type === 'SKIP_WAITING') sw.skipWaiting();
});

sw.addEventListener('fetch', (event) => {
	const request = event.request;
	const url = new URL(request.url);

	// Never touch: no respondWith, the browser handles it natively.
	if (shouldBypass(url, request, sw.location.origin)) return;

	if (request.mode === 'navigate') {
		event.respondWith(
			fetch(request).catch(async () => {
				const offline = await caches.match(OFFLINE_URL, { cacheName: CACHE });
				return offline ?? Response.error();
			})
		);
		return;
	}

	if (BUILD_PATHS.has(url.pathname)) {
		event.respondWith(
			caches.match(request, { cacheName: CACHE }).then((cached) => cached ?? fetch(request))
		);
	}
	// Everything else: no respondWith.
});
