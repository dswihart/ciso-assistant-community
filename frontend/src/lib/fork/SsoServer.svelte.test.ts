import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, expect, it, vi } from 'vitest';
import SsoServer from './SsoServer.svelte';

const server = {
	on: true,
	proof: { amr: ['mfa'], acr: [], context: [] },
	redirect_uri: 'https://ciso.example.test/api/accounts/oidc/openid_connect/login/callback/',
	acs_url: 'https://ciso.example.test/api/accounts/saml/0/acs/',
	sls_url: 'https://ciso.example.test/api/accounts/saml/0/sls/',
	metadata_url: 'https://ciso.example.test/api/accounts/saml/0/metadata/',
	signed_out_url: 'https://ciso.example.test/login'
};

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

it.each([
	['openid_connect', ['redirect_uri', 'signed_out_url']],
	['saml', ['acs_url', 'metadata_url', 'sls_url']]
] as const)(
	'shows the whole addresses for %s, on several lines if need be',
	async (provider, keys) => {
		vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => server }));
		render(SsoServer, { data: { provider } });
		for (const key of keys) {
			// The style of `code` keeps everything on one line, which leaves the window on a phone.
			const address = await screen.findByText(server[key]);
			expect(address.classList).toContain('whitespace-normal');
			expect(address.classList).toContain('break-all');
		}
	}
);
