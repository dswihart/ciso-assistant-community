import { ALLAUTH_API_URL, BASE_API_URL } from '#lib/utils/constants.js';
import { fail, redirect, isRedirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { activateTOTPSchema, registerWebAuthnSchema } from '#lib/utils/schemas.js';
import { setError, superValidate } from 'sveltekit-superforms';
import { zod4 as zod } from 'sveltekit-superforms/adapters';
import { safeTranslate } from '#lib/utils/i18n.js';
import { m } from '#paraglide/messages.js';
import {
	isRefused,
	prove,
	readRecoveryCodes,
	reason,
	wantedProof,
	type Proof
} from './second-factor';

export const load: PageServerLoad = async (event) => {
	// This page has its own frame (+layout@.svelte), so the check of the (app) layout does not run.
	const user = await event.locals.getUser();
	if (!user) redirect(302, '/login?next=/setup-mfa');
	event.setHeaders({ 'cache-control': 'no-store' }); // the page shows the secret

	const authenticatorsEndpoint = `${ALLAUTH_API_URL}/account/authenticators`;
	const authenticatorsResponse = await event
		.fetch(authenticatorsEndpoint)
		.then((res) => res.json());

	if (authenticatorsResponse.status === 200) {
		const authenticators = authenticatorsResponse.data;
		if (
			Array.isArray(authenticators) &&
			authenticators.some((auth) => auth.type === 'totp' || auth.type === 'webauthn') &&
			// The (app) layout asks the same, so the two never send a person in circles.
			!(await isRefused(event.fetch))
		) {
			redirect(302, '/');
		}
	}

	const totpEndpoint = `${authenticatorsEndpoint}/totp`;
	const totpResponse = await event.fetch(totpEndpoint).then((res) => res.json());
	const totp = totpResponse.meta;

	let webauthnCreationOptions = null;
	let proof: Proof | undefined;
	try {
		const webauthnEndpoint = `${ALLAUTH_API_URL}/account/authenticators/webauthn`;
		const webauthnRes = await event.fetch(webauthnEndpoint);
		if (webauthnRes.ok) {
			const webauthnData = await webauthnRes.json();
			webauthnCreationOptions = webauthnData.data?.creation_options ?? null;
		}
	} catch (err) {
		if (isRedirect(err)) proof = wantedProof(err);
		else console.error('Could not fetch WebAuthn creation options');
	}

	const registerWebAuthnForm = await superValidate(zod(registerWebAuthnSchema));

	return {
		proof,
		// For a person who has nothing but recovery codes.
		codesLeft: authenticatorsResponse.data?.find?.(
			(auth: { type: string }) => auth.type === 'recovery_codes'
		)?.unused_code_count as number | undefined,
		preferences: user.preferences,
		totp,
		webauthnCreationOptions,
		registerWebAuthnForm,
		title: m.setupMfa()
	};
};

export const actions: Actions = {
	prove,
	activateTOTP: async (event) => {
		const formData = await event.request.formData();
		if (!formData) return fail(400, { error: 'No form data' });

		const form = await superValidate(formData, zod(activateTOTPSchema));
		if (!form.valid) return fail(400, { form });

		const endpoint = `${ALLAUTH_API_URL}/account/authenticators/totp`;
		const requestInitOptions: RequestInit = {
			method: 'POST',
			body: JSON.stringify(form.data)
		};

		let data;
		try {
			data = await event.fetch(endpoint, requestInitOptions).then((res) => res.json());
		} catch (err) {
			return fail(401, { form, proof: wantedProof(err) });
		}

		if (data.status !== 200) {
			console.error('Could not activate TOTP', data);
			setError(form, 'code', reason(data, m.forkMfaCodeWrong()));
			return fail(data.status, { form });
		}

		// Revoke all user sessions (except the one which activated the TOTP)
		try {
			const revokeResponse = await event.fetch(`${BASE_API_URL}/iam/revoke-sessions/`, {
				method: 'POST'
			});
			if (!revokeResponse.ok) {
				console.error('Failed to revoke other sessions', await revokeResponse.text());
			}
		} catch (error) {
			console.error('Error revoking other sessions', error);
		}

		// The page shows the codes at once. A redirect would lose them.
		return { recoveryCodes: await readRecoveryCodes(event.fetch) };
	},
	registerWebAuthn: async (event) => {
		const formData = await event.request.formData();
		if (!formData) return fail(400, { error: 'No form data' });

		const form = await superValidate(formData, zod(registerWebAuthnSchema));
		if (!form.valid) return fail(400, { form });

		const credentialJson = formData.get('credential');
		if (!credentialJson || typeof credentialJson !== 'string') {
			return fail(400, { error: 'Missing credential' });
		}

		let credential;
		try {
			credential = JSON.parse(credentialJson);
		} catch {
			return fail(400, { error: 'Invalid credential' });
		}

		const endpoint = `${ALLAUTH_API_URL}/account/authenticators/webauthn`;
		const requestInitOptions: RequestInit = {
			method: 'POST',
			body: JSON.stringify({ name: form.data.name, credential })
		};

		let response;
		try {
			const res = await event.fetch(endpoint, requestInitOptions);
			response = await res.json();
		} catch (err) {
			if (isRedirect(err)) return fail(401, { form, proof: wantedProof(err) });
			return fail(502, { error: 'Could not register WebAuthn credential' });
		}

		if (response.status !== 200) {
			console.error('Could not register WebAuthn credential');
			if (Object.hasOwn(response, 'errors')) {
				response.errors.forEach((error: { param: string; message: string }) => {
					setError(form, error.param as any, error.message);
				});
			}
			return fail(response.status, { form });
		}

		// Revoke all user sessions (except the one which registered the key)
		try {
			const revokeResponse = await event.fetch(`${BASE_API_URL}/iam/revoke-sessions/`, {
				method: 'POST'
			});
			if (!revokeResponse.ok) {
				console.error('Failed to revoke other sessions', await revokeResponse.text());
			}
		} catch (error) {
			console.error('Error revoking other sessions', error);
		}

		return { recoveryCodes: await readRecoveryCodes(event.fetch) };
	}
};
