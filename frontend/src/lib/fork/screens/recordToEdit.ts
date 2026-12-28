import { error, redirect, type RequestEvent } from '@sveltejs/kit';
import { setFlash } from 'sveltekit-flash-message/server';
import { discardBody } from '#lib/utils/responses.js';
import { modelSchema } from '#lib/utils/schemas.js';
import { m } from '#paraglide/messages.js';
import { mayEdit } from './mayEdit';
import { isOnlyRead } from './onlyRead';
import { recordPage } from './recordPage';
import { leadToList, type Opened } from './recordToShow';
import { TIME_TO_READ } from './refusals';

/** Has the app a form for these records? The library labels, for example, have none. */
const hasForm = (model: string) =>
	!isOnlyRead(model) && Object.keys(modelSchema(model).shape).length > 0;

/**
 * Where an edit page asks for its record. The server has a form only for some kinds of records, and
 * it fails when the form of another kind is asked for. Such a record is only looked up.
 */
export const addressToEdit = (address: string, model: string): string =>
	hasForm(model) ? address : address.replace(/\/object\/$/, '/');

/**
 * The record for an edit page, from the answer of the server. Not every record has a form: the app
 * writes the history of a tier and the commitments itself, and an actor stands for a user, a team or
 * an entity. For these the server answers with an error, and so it does for a record that is gone.
 * Then this leads to the page of the record, or to the list when there is no such record, and says
 * why. Whoever may not change the record is led to its page too. While the server fails nobody knows
 * whether it may be changed, so that stays an error with its own number.
 */
export async function recordToEdit(
	answer: Response,
	event: Opened & Pick<RequestEvent, 'fetch' | 'params'>
): Promise<any> {
	// Two pages of a user stand below the edit page: the password and the second factor.
	const record = recordPage(event.url.pathname.replace(/(\/edit)\/[\w-]+$/, '$1'));
	const model = record.split('/')[1];
	const editable = hasForm(model);
	if (answer.ok && editable) {
		const object = await answer.json();
		if (await mayEdit(model, object, event)) return object;
	} else await discardBody(answer);
	// The page of a record says the same, and leads to the same list.
	if (answer.status === 404) return leadToList(event, `/${model}`);
	// The layouts above go first, as in `leadToList`.
	await event.parent();
	if (editable && (answer.status === 429 || answer.status >= 500))
		error(answer.status, 'This could not be loaded.');
	setFlash(
		{ type: 'warning', message: m.forkNotForEditing(), timeout: TIME_TO_READ },
		event.cookies
	);
	redirect(302, record);
}
