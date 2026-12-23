import { redirect, type Cookies } from '@sveltejs/kit';
import { setFlash } from 'sveltekit-flash-message/server';
import { m } from '#paraglide/messages.js';
import { TIME_TO_READ } from './refusals';

/** guard shuts some exports while a second person has an account. Leads back and says so. */
export async function sayWhenShut(answer: Response, cookies: Cookies, back: string) {
	if (answer.status !== 404) return;
	const body = await answer
		.clone()
		.json()
		.catch(() => null);
	if (body?.error !== 'guard.shut') return;
	setFlash({ type: 'error', message: m.forkExportShut(), timeout: TIME_TO_READ }, cookies);
	redirect(303, back);
}
