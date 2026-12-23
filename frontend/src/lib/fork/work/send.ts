// Posts to a form action and says whether the backend really took it.
// An action that returns `{ status, body }` is always a "success" for SvelteKit, also when the
// backend refused. So the status inside has to be read as well.

import { deserialize } from '$app/forms';
import { safeTranslate } from '#lib/utils/i18n.js';
import { m } from '#paraglide/messages.js';

export type Sent = { ok: true; body: any } | { ok: false; reason: string };

/** The texts in an answer of the backend, whatever its shape. */
export function reasonIn(body: unknown): string {
	const texts: string[] = [];
	const collect = (part: unknown) => {
		if (typeof part === 'string') texts.push(safeTranslate(part));
		else if (part && typeof part === 'object') Object.values(part).forEach(collect);
	};
	collect(body);
	return [...new Set(texts)].join(' ').slice(0, 400);
}

/** Why an answer with this status is no success, in words for the person at the screen. */
export function reasonFor(status: number, body: unknown): string {
	if (status === 401) return m.forkWorkSignedOut();
	return (status < 500 && reasonIn(body)) || m.forkWorkServerProblem();
}

export async function send(
	action: string,
	values: Record<string, unknown>,
	keepalive = false
): Promise<Sent> {
	let text: string;
	try {
		const response = await fetch(action, {
			method: 'POST',
			headers: { 'x-sveltekit-action': 'true' },
			body: JSON.stringify(values),
			// A browser takes at most 64 KB along when the page is closed.
			keepalive
		});
		text = await response.text();
	} catch {
		return { ok: false, reason: m.forkWorkNoConnection() };
	}
	try {
		const result = deserialize(text) as { type: string; data?: { status?: number; body?: any } };
		if (result.type === 'redirect') return { ok: false, reason: m.forkWorkSignedOut() };
		const { status = 500, body } = result.data ?? {};
		if (result.type === 'success' && status < 400) return { ok: true, body };
		return { ok: false, reason: reasonFor(status, body) };
	} catch {
		// Not an answer of the app: for example the page of a proxy.
		return { ok: false, reason: m.forkWorkServerProblem() };
	}
}

/** A route that needs a signed-in person can answer 403 for other reasons. This one says 401. */
export const isSignedOut = (): Promise<boolean> =>
	fetch('/fe-api/notifications/unread-count')
		.then((answer) => answer.redirected || answer.status === 401)
		.catch(() => false);
