import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';

vi.mock('sveltekit-flash-message/server', () => ({ setFlash: vi.fn() }));
// The generated translations are tens of MB.
vi.mock('#paraglide/messages.js', () => {
	const messages: object = new Proxy(
		{},
		{
			has: (_, key) => typeof key === 'string' && key !== 'then',
			get: (_, key) =>
				typeof key !== 'string' || key === 'then' ? undefined : key === 'm' ? messages : () => key
		}
	);
	return messages;
});

import { listViewFields } from '#lib/utils/table.js';
import { load } from '../../../routes/(app)/(third-party)/compliance-assessments/[id=uuid]/+page.server.js';

it('asks for columns of a framework that the server sends', () => {
	const python = readFileSync('../backend/core/serializers.py', 'utf8');
	const [, sent] = python.split('class FrameworkReadSerializer(');
	const { head, body } = listViewFields.frameworks;
	expect(body[head.indexOf('complianceAssessments')]).toBe('has_compliance_assessments');
	expect(sent.split('\nclass ')[0]).toContain('has_compliance_assessments = ');
});

it('does not hand the source framework to the form that maps to another one', async () => {
	const ids = ['1', '2', '3', '4'].map((n) => `3f0a4a1e-6d1c-4b0e-9f0e-0a4b8f6f1c1${n}`);
	const [id, framework, perimeter, folder] = ids;
	const audit = {
		id,
		name: 'Audit',
		framework: { id: framework },
		perimeter: { id: perimeter },
		folder: { id: folder }
	};
	const data: any = await load({
		params: { id },
		cookies: { get: () => undefined },
		locals: {},
		fetch: async (url: string) =>
			new Response(JSON.stringify(url.endsWith(`/${id}/`) ? audit : { results: [] }))
	} as any);
	// The form library copies between forms with the same id.
	expect(data.auditCreateForm.id).not.toBe(data.auditCloneForm.id);
	expect(data.auditCreateForm.data).toMatchObject({ baseline: id, perimeter });
	expect(data.auditCreateForm.data.framework).toBeFalsy();
	expect(data.auditCloneForm.data).toMatchObject({ baseline: id, perimeter, framework });
});
