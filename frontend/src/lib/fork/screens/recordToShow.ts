import { error, redirect, type RequestEvent } from '@sveltejs/kit';
import { setFlash } from 'sveltekit-flash-message/server';
import { discardBody } from '#lib/utils/responses.js';
import { m } from '#paraglide/messages.js';

/** What a `load` of the server gets, as far as it is needed here. */
export type Opened = Pick<RequestEvent, 'cookies' | 'locals' | 'url'> & {
	parent: () => Promise<unknown>;
};

/**
 * Leads to the list and says why, as `loadDetail` does. The server gives the same answer for a record
 * that is gone and for one that the person may not see, so the message must not say which it is.
 */
export async function leadToList(event: Opened, list: string): Promise<never> {
	// The layouts above can lead elsewhere: to the sign-in, the second factor or the page of a vendor.
	// They go first, because there the message below would be wrong.
	await event.parent();
	const inFocus =
		event.cookies.get('focus_folder_id') && (await event.locals.getFeatureFlags())?.focus_mode;
	const message = inFocus ? m.objectNotReachableFromCurrentFocus() : m.objectNotFound();
	setFlash({ type: 'warning', message }, event.cookies);
	// Every list sends a vendor on to the dashboard, and the message would be lost on the way.
	redirect(302, (await event.locals.getUser())?.is_third_party ? '/auditee-dashboard' : list);
}

/**
 * The record for a page, from the answer of the server. Without a record this leads to the list. Any
 * other refusal stays an error with its own number, so a failure never looks like a deleted record.
 * @param list where the list is, when the address of the page does not begin with it
 * @param parts answers that belong to the record. Nobody reads them when there is none.
 */
export async function recordToShow(
	answer: Response,
	event: Opened,
	{ list, parts = [] }: { list?: string; parts?: Response[] } = {}
): Promise<any> {
	if (answer.ok) return answer.json();
	await discardBody(answer, ...parts);
	// The address is read only here: a layout that has read it loads again on every navigation.
	if (answer.status === 404)
		await leadToList(event, list ?? `/${event.url.pathname.split('/')[1]}`);
	// The layouts above go first here too: after a session has ended they lead to the sign-in, and a link
	// inside the app does not load them by itself.
	await event.parent();
	error(answer.status, answer.statusText || 'This could not be loaded.');
}
