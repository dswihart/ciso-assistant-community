import type { RequestEvent } from '@sveltejs/kit';
import { canPerformActionOnObject, resolveObjectDomain } from '#lib/utils/access-control.js';
import { BASE_API_URL } from '#lib/utils/constants.js';
import { getModelInfo } from '#lib/utils/crud.js';
import { discardBody } from '#lib/utils/responses.js';
import type { Opened } from './recordToShow';

// The server has a right of its own for a policy, while the app treats it as an applied control.
const OTHER_NAME: Record<string, string> = { policies: 'policy' };
// The Community edition only reads these and the Enterprise edition edits them. The server knows.
const ASK_SERVER = ['roles'];

/**
 * May this person change this record? It asks what the Edit button asks, so the button and the
 * address of the edit page agree. A record of a library has no such button. When that cannot be known
 * the answer is yes: the form opens, and the server decides about the save.
 * @param object the record, as the edit page has read it for its form
 */
export async function mayEdit(
	urlModel: string,
	object: Record<string, any>,
	event: Opened & Pick<RequestEvent, 'fetch' | 'params'>
): Promise<boolean> {
	// It comes from a library, and the server refuses every change.
	if (object.urn) return false;
	const user = await event.locals.getUser();
	const model = getModelInfo(urlModel);
	if (!user?.domain_permissions || !user.permission_sets || !model?.name) return true;

	const names = [model.name, OTHER_NAME[urlModel]].filter(Boolean);
	const allowed = (record: Record<string, any>) =>
		names.some((name) =>
			canPerformActionOnObject({ user, action: 'change', model: name, object: record })
		);
	const ask = ASK_SERVER.includes(urlModel);
	if (!ask && resolveObjectDomain(model.name, object) && allowed(object)) return true;

	// The data of a form can come without the domain. The button looks at the record as it is shown.
	const shown = await event
		.fetch(`${BASE_API_URL}/${model.endpointUrl ?? urlModel}/${event.params.id}/`)
		.catch(() => undefined);
	if (!shown?.ok) {
		await discardBody(shown);
		return true;
	}
	const methods = shown.headers.get('allow');
	if (ask && methods && !/\b(PUT|PATCH)\b/.test(methods)) {
		await discardBody(shown);
		return false;
	}
	return allowed(await shown.json());
}
