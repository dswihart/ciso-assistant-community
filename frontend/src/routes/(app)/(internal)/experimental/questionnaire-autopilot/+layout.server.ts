import { redirect } from '@sveltejs/kit';
import { setFlash } from 'sveltekit-flash-message/server';
import { TIME_TO_READ } from '#lib/fork/screens/refusals.js';
import { m } from '#paraglide/messages.js';
import type { LayoutServerLoad } from './$types';

/** The pages below this one ask the AI assistant. Without it they end in an error. */
export const load: LayoutServerLoad = async ({ cookies, locals, parent }) => {
	if ((await locals.getFeatureFlags())?.chat_mode) return;
	// The layouts above go first: they can lead to the sign-in or to the second factor.
	await parent();
	setFlash({ type: 'warning', message: m.forkAssistantOff(), timeout: TIME_TO_READ }, cookies);
	redirect(302, '/experimental');
};
