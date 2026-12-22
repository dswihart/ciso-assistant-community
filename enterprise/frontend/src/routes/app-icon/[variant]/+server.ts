import { BASE_API_URL } from '#lib/utils/constants.js';
import { error, redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

/** Icon sizes that the backend draws from the logo, and the icon to use without a logo. */
const DEFAULT_ICONS: Record<string, string> = {
	'180': '/icons/apple-touch-icon.png',
	'192': '/icons/icon-192.png',
	'512': '/icons/icon-512.png',
	'512-maskable': '/icons/icon-512-maskable.png'
};

/** Icon of the installed app. */
export const GET: RequestHandler = async ({ fetch, params }) => {
	if (!Object.hasOwn(DEFAULT_ICONS, params.variant)) error(404, 'Not found');

	const custom: { data: string } | null = await fetch(
		`${BASE_API_URL}/client-settings/app-icon/${params.variant}/`
	)
		.then((res) => (res.ok ? res.json() : null))
		.catch(() => null);

	if (!custom) redirect(302, DEFAULT_ICONS[params.variant]);

	return new Response(Buffer.from(custom.data, 'base64'), {
		headers: {
			// Who may see the logo is a setting, so no shared cache and no long life
			'Cache-Control': 'private, no-cache',
			'Content-Security-Policy': 'sandbox',
			'X-Content-Type-Options': 'nosniff',
			'Content-Type': 'image/png'
		}
	});
};
