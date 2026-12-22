import { BASE_API_URL } from '#lib/utils/constants.js';
import type { RequestHandler } from './$types';
import defaultManifest from '../../../static/manifest.webmanifest?raw';

type Identity = { name?: string | null; icon_version?: string | null };

const NO_IDENTITY: Identity = {};

/** The web app manifest of the community edition, with the name and logo of the instance. */
export const GET: RequestHandler = async ({ fetch }) => {
	// The backend decides what this viewer may see. The session is not validated here:
	// that would sign a person out who is in the middle of single sign-on.
	const identity: Identity = await fetch(`${BASE_API_URL}/client-settings/app-identity/`)
		.then((res) => (res.ok ? res.json() : NO_IDENTITY))
		.catch(() => NO_IDENTITY);

	const manifest = JSON.parse(defaultManifest);
	if (identity.name) {
		manifest.name = identity.name;
		manifest.short_name = identity.name;
		delete manifest.description;
	}
	if (identity.icon_version) {
		const icon = (variant: string, size: string, purpose: string) => ({
			src: `/app-icon/${variant}?v=${encodeURIComponent(identity.icon_version!)}`,
			sizes: size,
			type: 'image/png',
			purpose
		});
		manifest.icons = [
			icon('192', '192x192', 'any'),
			icon('512', '512x512', 'any'),
			icon('512-maskable', '512x512', 'maskable')
		];
	}
	return new Response(JSON.stringify(manifest), {
		headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-store' }
	});
};
