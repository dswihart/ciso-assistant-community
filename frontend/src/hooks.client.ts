import { page } from '$app/state';
import { DEFAULT_LANGUAGE } from '#lib/utils/constants.js';
import { defineCustomClientStrategy } from '#paraglide/runtime.js';
import { forgetOnSignOut } from '#lib/utils/sign-out.js'; // fork

forgetOnSignOut();

defineCustomClientStrategy('custom-userPreference', {
	getLocale: () => {
		return page?.data?.user?.preferences?.lang;
	},
	/**
	 * NOTE: setLocale is delegated to paraglide's cookie strategy
	 */
	setLocale: async () => {}
});

defineCustomClientStrategy('custom-fallback', {
	getLocale: () => {
		return DEFAULT_LANGUAGE;
	},
	setLocale: async () => {}
});
