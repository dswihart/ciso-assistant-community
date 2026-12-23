import { passOn, part } from '#lib/fork/sso-passage.js';
import type { RequestHandler } from './$types';

// The backend's addresses end with a slash. Without this the slash is taken off with a redirect.
export const trailingSlash = 'always';

export const GET: RequestHandler = (event) =>
	passOn(event, `/accounts/saml/${part(event.params.organization)}/acs/finish/`);
