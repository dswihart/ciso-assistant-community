import { fail, redirect, type Actions } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { setFlash } from 'sveltekit-flash-message/server';
import { recordToEdit } from '#lib/fork/screens/recordToEdit.js';
import { BASE_API_URL } from '#lib/utils/constants.js';
import { m } from '#paraglide/messages.js';
import { safeTranslate } from '#lib/utils/i18n.js';

export const load: PageServerLoad = async (event) => {
	const { params, fetch } = event;
	const objectEndpoint = `${BASE_API_URL}/users/${params.id}/object/`;
	const object = await recordToEdit(await fetch(objectEndpoint), event);
	return { object, title: m.disableMFA() };
};

export const actions: Actions = {
	default: async (event) => {
		const endpoint = `${BASE_API_URL}/iam/disable-mfa/`;

		const res = await event.fetch(endpoint, {
			method: 'POST',
			body: JSON.stringify({ user: event.params.id })
		});

		if (!res.ok) {
			let payload: Record<string, unknown> = {};
			try {
				payload = await res.json();
			} catch (err) {
				console.warn('disable-mfa: backend returned a non-JSON error body', err);
			}
			const errorKey = typeof payload.error === 'string' ? payload.error : 'errorDisablingMFA';
			setFlash({ type: 'error', message: safeTranslate(errorKey) }, event);
			return fail(res.status, { error: errorKey });
		}

		setFlash({ type: 'success', message: m.mfaDisabledSuccessfully() }, event);
		redirect(302, `/users/${event.params.id}`);
	}
};
