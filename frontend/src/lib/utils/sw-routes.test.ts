import { describe, expect, it } from 'vitest';
import { shouldBypass } from './sw-routes';

const ORIGIN = 'https://ciso.example.com';

function check(
	path: string,
	init: { method?: string; headers?: Record<string, string>; mode?: string } = {},
	origin = ORIGIN
) {
	const url = new URL(path, origin);
	return shouldBypass(
		url,
		{
			method: init.method ?? 'GET',
			headers: new Headers(init.headers ?? {}),
			mode: init.mode ?? 'navigate'
		},
		ORIGIN
	);
}

describe('shouldBypass: not cacheable', () => {
	it.each(['POST', 'PUT', 'PATCH', 'DELETE', 'post'])('bypasses method %s', (method) => {
		expect(check('/analytics', { method })).toBe(true);
	});

	it('bypasses cross-origin requests', () => {
		expect(check('https://cdn.other.com/a.js')).toBe(true);
		expect(check('http://ciso.example.com/analytics')).toBe(true);
		expect(check('https://ciso.example.com:8443/analytics')).toBe(true);
	});

	it('bypasses non-http protocols', () => {
		expect(check('chrome-extension://abc/x.js')).toBe(true);
	});

	it.each([
		'/api',
		'/api/',
		'/api/risk-matrices/',
		'/fe-api',
		'/fe-api/notifications/unread-count'
	])('bypasses %s', (p) => {
		expect(check(p)).toBe(true);
	});

	it.each([
		'/__data.json',
		'/applied-controls/__data.json',
		'/applied-controls/__data.json?x-sveltekit-invalidated=001',
		'/applied-controls/%5F%5Fdata.json',
		'/foo?x=__data.json',
		'/foo?x=%5F%5Fdata.json'
	])('bypasses __data.json: %s', (p) => {
		expect(check(p)).toBe(true);
	});

	it.each([
		'/mcp',
		'/mcp/sse',
		'/login',
		'/login/',
		'/login/mfa/webauthn',
		'/logout',
		'/sso/redirect',
		'/password-reset',
		'/password-reset/key/abc',
		'/first-connexion',
		'/reauthenticate',
		'/setup-mfa',
		'/trust',
		'/trust/documents/tok',
		'/trust/snapshot/tok/export',
		'/select-options'
	])('bypasses auth/streaming route %s', (p) => {
		expect(check(p)).toBe(true);
	});

	it('is case-insensitive, slash-collapsing and decodes the path', () => {
		expect(check('/API/risks')).toBe(true);
		expect(check('/%61pi/risks')).toBe(true);
		expect(check('//api/risks')).toBe(true);
		expect(check('/Fe-Api/x')).toBe(true);
		expect(check('/%6Cogin')).toBe(true);
	});

	it('resolves dot segments before matching (URL parser)', () => {
		expect(check('/foo/../api/x')).toBe(true);
		expect(check('/foo/%2e%2e/login')).toBe(true);
	});

	it('fails closed on malformed percent-encoding', () => {
		expect(check('/analytics/%E0%A4%A')).toBe(true);
	});

	it('bypasses Authorization, Range and event-stream requests', () => {
		expect(check('/analytics', { headers: { Authorization: 'Token x' } })).toBe(true);
		expect(check('/analytics', { headers: { Range: 'bytes=0-10' } })).toBe(true);
		expect(check('/analytics', { headers: { Accept: 'text/event-stream' } })).toBe(true);
	});

	it.each([
		'/risk-assessments/123/export/pdf',
		'/risk-assessments/123/export/csv/',
		'/backup-restore/dump-db',
		'/settings/saml/download-cert',
		'/evidences/123/attachment',
		'/documents/123/read/file',
		'/documents/123/read/pdf',
		'/frameworks/123/excel-template',
		'/workflows/123/export-yaml',
		'/reports/dora-roi/download',
		'/quick-form-responses/123/report',
		'/applied-controls/export'
	])('bypasses download/export endpoint %s', (p) => {
		expect(check(p)).toBe(true);
	});
});

describe('shouldBypass: left to the service worker', () => {
	it.each([
		'/',
		'/analytics',
		'/analytics/',
		'/applied-controls',
		'/applied-controls/?search=a',
		'/compliance-assessments/0b8c1a1e-1111-2222-3333-444444444444',
		'/_app/immutable/chunks/abc.js',
		'/offline.html',
		'/manifest.webmanifest',
		'/icons/icon-192.png',
		'/favicon.ico'
	])('does not bypass %s', (p) => {
		expect(check(p)).toBe(false);
	});

	it('does not bypass lookalike prefixes (segment boundary; no such page routes)', () => {
		expect(check('/apiary')).toBe(false);
		expect(check('/api-docs')).toBe(false);
		expect(check('/fe-apis')).toBe(false);
		expect(check('/login-help')).toBe(false);
		expect(check('/trustworthy')).toBe(false);
		expect(check('/mcpx')).toBe(false);
		expect(check('/reports')).toBe(false);
	});

	it('accepts a non-navigation GET for a static asset', () => {
		expect(check('/_app/immutable/a.css', { mode: 'no-cors' })).toBe(false);
	});
});
