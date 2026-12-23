import type { LayoutServerLoad } from './$types';
import { redirect } from '@sveltejs/kit';
import { loadFlash } from 'sveltekit-flash-message/server';
import { countOpenTasks } from '#lib/utils/vendorTasks.js';
import { isProvenElsewhere, isRefused } from './setup-mfa/second-factor';

const loginPageRegex = /^[a-zA-Z0-9]+:\/\/[^\/]+\/login\/?.*$/;

export const load = loadFlash(async ({ fetch, locals, url, cookies, request }) => {
	const user = await locals.getUser();
	if (!user && !url.pathname.includes('/login')) {
		redirect(302, `/login?next=${encodeURIComponent(url.pathname + url.search)}`);
	}

	const [settings, featureflags, refused] = await Promise.all([
		locals.getSettings(),
		locals.getFeatureFlags(),
		isRefused(fetch)
	]);

	// Nobody is exempt, also no administrator. After single sign-on the second factor of the
	// provider counts when the API accepts it. The path is read last: a layout that has read it
	// loads again on every navigation.
	const hasNone = !refused && settings?.enforce_mfa && user && !user.has_mfa_enabled;
	if (
		user &&
		(refused || (hasNone && !(await isProvenElsewhere(fetch)))) &&
		!url.pathname.startsWith('/setup-mfa') &&
		!url.pathname.startsWith('/reauthenticate')
	) {
		redirect(302, '/setup-mfa');
	}

	if (user) {
		const referer = request.headers.get('referer') ?? '';
		const fromLogin = loginPageRegex.test(referer);
		if (fromLogin) {
			cookies.set('from_login', 'true', {
				httpOnly: false,
				sameSite: 'lax',
				path: '/',
				secure: true
			});
		}
	}
	const openTasks =
		user?.is_third_party && featureflags?.tasks !== false ? await countOpenTasks(fetch) : 0;
	return { user, settings, featureflags, openTasks };
}) satisfies LayoutServerLoad;
