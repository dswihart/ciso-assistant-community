import { ALLAUTH_API_URL, BASE_API_URL } from '#lib/utils/constants.js';
import { m } from '#paraglide/messages.js';
import { fail, isRedirect } from '@sveltejs/kit';
import type { RequestEvent } from './$types';

type Fetch = typeof globalThis.fetch;

/** What the server wants to see once more before it adds a second factor. */
export type Proof = 'password' | 'recovery_codes';

/**
 * Does the API refuse this person until a second factor is set up?
 *
 * The API decides, not the page: `has_mfa_enabled` also counts recovery codes, which the API does
 * not accept as a second factor. Any address that needs one will do, this one is cheap.
 */
export async function isRefused(fetch: Fetch): Promise<boolean> {
	try {
		const res = await fetch(`${BASE_API_URL}/build/`);
		return res.status === 403 && (await res.text()).includes('mfa_enrollment_required');
	} catch {
		return false;
	}
}

/** Has the identity provider proven a second factor for this session, so that nobody needs one here? */
export async function isProvenElsewhere(fetch: Fetch): Promise<boolean> {
	try {
		const res = await fetch(`${BASE_API_URL}/guard/second-factor/`);
		return res.ok && (await res.json()).by === 'provider';
	} catch {
		return false;
	}
}

/**
 * The server hook answers a call that needs a fresh proof with a redirect to /reauthenticate.
 * The set-up page asks for the proof itself, so that it can say why. Every other error goes on.
 */
export function wantedProof(err: unknown): Proof {
	if (isRedirect(err)) {
		const { pathname, searchParams } = new URL(err.location, 'http://localhost');
		if (pathname === '/reauthenticate') {
			if (searchParams.get('method') === 'password') return 'password';
			if (searchParams.get('types') === 'recovery_codes') return 'recovery_codes';
		}
	}
	throw err;
}

type Answer = { status?: number; errors?: { code?: string; message: string }[] };

/** One sentence for an answer of allauth that is not a yes. `wrong` is ours for a wrong entry. */
export function reason(answer: Answer, wrong: string): string {
	if (answer.status === 429) return m.tooManyAttempts();
	const error = answer.errors?.[0];
	if (error?.code === 'incorrect_code' || error?.code === 'incorrect_password') return wrong;
	return error?.message ?? m.forkMfaFailed();
}

/** Form action: takes the password, or a recovery code from a person who has nothing else. */
export async function prove({ request, fetch }: RequestEvent) {
	const entry = await request.formData();
	const proof: Proof = entry.has('code') ? 'recovery_codes' : 'password';
	const [address, body, wrong] =
		proof === 'password'
			? ['reauthenticate', { password: entry.get('password') }, m.forkMfaPasswordWrong()]
			: [
					'2fa/reauthenticate',
					{ code: String(entry.get('code')).replace(/\s/g, '') },
					m.forkMfaRecoveryWrong()
				];

	const res = await fetch(`${ALLAUTH_API_URL}/auth/${address}`, {
		method: 'POST',
		body: JSON.stringify(body)
	});
	if (res.ok) return { proof: undefined };

	const answer: Answer = await res.json().catch(() => ({}));
	return fail(res.status, { proof, proofError: reason(answer, wrong as string) });
}

/** The codes that were made with the first factor, or null when the server does not show them. */
export async function readRecoveryCodes(fetch: Fetch): Promise<string[] | null> {
	try {
		const res = await fetch(`${ALLAUTH_API_URL}/account/authenticators/recovery-codes`);
		const codes = (await res.json()).data?.unused_codes;
		return Array.isArray(codes) && codes.length > 0 ? codes : null;
	} catch {
		return null;
	}
}
