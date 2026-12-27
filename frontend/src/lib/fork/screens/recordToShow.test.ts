import { redirect } from '@sveltejs/kit';
import { beforeEach, expect, it, vi } from 'vitest';

const setFlash = vi.hoisted(() => vi.fn());
vi.mock('sveltekit-flash-message/server', () => ({ setFlash }));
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

import { load as impactReport } from '../../../routes/(app)/(internal)/business-impact-analysis/[id=uuid]/report/+page.server.js';
import { load as impactOverTime } from '../../../routes/(app)/(internal)/business-impact-analysis/[id=uuid]/visual/+page.server.js';
import { load as analytics } from '../../../routes/(app)/(internal)/compliance-assessments/[id=uuid]/advanced-analytics/+page.server.js';
import { load as auditPlan } from '../../../routes/(app)/(internal)/compliance-assessments/[id=uuid]/action-plan/+page.server.js';
import { load as evidences } from '../../../routes/(app)/(internal)/compliance-assessments/[id=uuid]/evidences-list/+page.server.js';
import { load as flash } from '../../../routes/(app)/(internal)/compliance-assessments/[id=uuid]/flash-mode/+page.server.js';
import { load as dora } from '../../../routes/(app)/(internal)/dora-incident-reports/[id=uuid]/+page.server.js';
import { load as mapping } from '../../../routes/(app)/(internal)/experimental/mapping/[id=uuid]/+page.server.js';
import { load as findingsPlan } from '../../../routes/(app)/(internal)/findings-assessments/[id=uuid]/action-plan/+page.server.js';
import { load as framework } from '../../../routes/(app)/(internal)/frameworks/[id=uuid]/+page.server.js';
import { load as frameworkReport } from '../../../routes/(app)/(internal)/frameworks/[id=uuid]/report/+page.server.js';
import { load as journey } from '../../../routes/(app)/(internal)/journeys/[id=uuid]/+page.server.js';
import { load as loaded } from '../../../routes/(app)/(internal)/loaded-libraries/[id=uuid]/+layout.server.js';
import { load as mode } from '../../../routes/(app)/(internal)/operating-modes/[id=uuid]/+page.server.js';
import { load as studyPlan } from '../../../routes/(app)/(internal)/quantitative-risk-studies/[id=uuid]/action-plan/+page.server.js';
import { load as summary } from '../../../routes/(app)/(internal)/quantitative-risk-studies/[id=uuid]/executive-summary/+page.server.js';
import { load as keyMetrics } from '../../../routes/(app)/(internal)/quantitative-risk-studies/[id=uuid]/key-metrics/+page.server.js';
import { load as matrix } from '../../../routes/(app)/(internal)/risk-matrices/[id=uuid]/+layout.server.js';
import { load as roTo } from '../../../routes/(app)/(internal)/ro-to/[id=uuid]/+page.server.js';
import { load as library } from '../../../routes/(app)/(internal)/stored-libraries/[id=uuid]/+layout.server.js';
import { load as secondFactor } from '../../../routes/(app)/(internal)/users/[id=uuid]/edit/disable-mfa/+page.server.js';
import { load as password } from '../../../routes/(app)/(internal)/users/[id=uuid]/edit/set-password/+page.server.js';
import { load as flow } from '../../../routes/(app)/(internal)/validation-flows/[id=uuid]/+page.server.js';
import { load as assignments } from '../../../routes/(app)/(third-party)/compliance-assessments/[id=uuid]/assignments/+page.server.js';
import { load as table } from '../../../routes/(app)/(third-party)/compliance-assessments/[id=uuid]/table-mode/+page.server.js';
import { load as requirement } from '../../../routes/(app)/(third-party)/requirement-assessments/[id=uuid]/+page.server.js';

const id = '3f0a4a1e-6d1c-4b0e-9f0e-0a4b8f6f1c11';
const record = { id, name: 'Yearly audit', compliance_assessment: { id: 'a1' }, requirement: {} };
const part = { results: [], count: 0, requirement_assessments: [], requirements: [] };
const refusal = (status: number) => Response.json({ detail: 'No.' }, { status });
const webPage = (status: number) => new Response('<!doctype html>', { status });

/** The page, its address, and the list for a record that is gone. */
const pages: [string, any, string, string][] = [
	['compliance-assessments', auditPlan, '/action-plan', '/compliance-assessments'],
	['compliance-assessments', analytics, '/advanced-analytics', '/compliance-assessments'],
	['compliance-assessments', evidences, '/evidences-list', '/compliance-assessments'],
	['compliance-assessments', flash, '/flash-mode', '/compliance-assessments'],
	['compliance-assessments', assignments, '/assignments', '/compliance-assessments'],
	['compliance-assessments', table, '/table-mode', '/compliance-assessments'],
	['findings-assessments', findingsPlan, '/action-plan', '/findings-assessments'],
	['quantitative-risk-studies', studyPlan, '/action-plan', '/quantitative-risk-studies'],
	['frameworks', framework, '', '/frameworks'],
	['operating-modes', mode, '', '/operating-modes'],
	['risk-matrices', matrix, '', '/risk-matrices'],
	['ro-to', roTo, '', '/ro-to'],
	['stored-libraries', library, '', '/libraries'],
	['validation-flows', flow, '', '/validation-flows'],
	['requirement-assessments', requirement, '', '/requirement-assessments'],
	['experimental/mapping', mapping, '', '/requirement-mapping-sets'],
	// These stayed open and empty.
	['dora-incident-reports', dora, '', '/dora-incident-reports'],
	['business-impact-analysis', impactReport, '/report', '/business-impact-analysis'],
	['business-impact-analysis', impactOverTime, '/visual', '/business-impact-analysis'],
	['loaded-libraries', loaded, '', '/libraries'],
	['users', secondFactor, '/edit/disable-mfa', '/users'],
	['users', password, '/edit/set-password', '/users'],
	['quantitative-risk-studies', keyMetrics, '/key-metrics', '/quantitative-risk-studies'],
	['quantitative-risk-studies', summary, '/executive-summary', '/quantitative-risk-studies'],
	['frameworks', frameworkReport, '/report', '/frameworks'],
	['journeys', journey, '', '/journeys']
];
/** These only ask whether the record is there, or show a part of it. */
const withoutRecord = [library, loaded, password, keyMetrics, summary, frameworkReport, journey];

type Setting = {
	focus?: string;
	flags?: Record<string, boolean>;
	parent?: () => Promise<unknown>;
	parts?: () => Response;
	vendor?: boolean;
};

/** Opens a page. `answer` is what the server says about the record, `parts` about all the rest. */
async function open(load: any, path: string, answer: () => Response, setting: Setting = {}) {
	const {
		focus,
		flags = {},
		parent = async () => ({}),
		parts = () => Response.json(part),
		vendor = false
	} = setting;
	const asked: Response[] = [];
	const event = {
		params: { id },
		parent,
		url: new URL(path, 'https://localhost'),
		cookies: { get: (name: string) => (name === 'focus_folder_id' ? focus : undefined) },
		locals: {
			// Later than any answer of the server, as in the app: it is one more request.
			getFeatureFlags: () => new Promise((done) => setTimeout(done, 5, { dora: true, ...flags })),
			getUser: async () => ({ id: 'user', is_third_party: vendor })
		},
		fetch: async (address: string) => {
			const own = new RegExp(`/${id}/((object|build-table|dashboard)/)?$`).test(String(address));
			const response = own ? answer() : parts();
			asked.push(response);
			return response;
		}
	};
	const result = await load(event).catch((thrown: any) => thrown);
	// What comes later is not waited for, and may be refused.
	await Promise.allSettled(Object.values(result?.stream ?? {}));
	return { result, asked };
}

beforeEach(() => void setFlash.mockReset());

it.each(pages)('/%s: a record that is gone leads to the list', async (path, load, page, list) => {
	// The rest is refused as well. The lists call an id that is not there a bad request.
	for (const parts of [() => refusal(404), () => refusal(400), () => webPage(500)]) {
		setFlash.mockReset();
		const { result } = await open(load, `/${path}/${id}${page}`, () => refusal(404), { parts });
		expect(result).toMatchObject({ status: 302, location: list });
		expect(setFlash).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ type: 'warning', message: 'objectNotFound' }),
			expect.anything()
		);
	}
});

it.each(pages)('/%s: a failure of the server stays an error', async (path, load, page) => {
	// Below an edit page a refusal leads to the record, as for the edit page itself.
	for (const status of page.startsWith('/edit/') ? [500, 502] : [403, 500, 502]) {
		const { result } = await open(load, `/${path}/${id}${page}`, () => webPage(status), {
			parts: () => webPage(status)
		});
		expect(result.status).toBe(status);
		expect(result.location).toBeUndefined();
	}
	expect(setFlash).not.toHaveBeenCalled();
});

it.each(pages.filter(([path]) => path !== 'experimental/mapping'))(
	'/%s: a record that is there is no deleted one when the rest fails',
	async (path, load, page) => {
		const { result } = await open(load, `/${path}/${id}${page}`, () => Response.json(record), {
			parts: () => webPage(500)
		});
		expect(result?.location).toBeUndefined();
		expect(setFlash).not.toHaveBeenCalled();
	}
);

it.each(pages)('/%s: opens a record that is there', async (path, load, page) => {
	const { result } = await open(load, `/${path}/${id}${page}`, () => Response.json(record));
	expect(result).not.toBeInstanceOf(Error);
	expect(result?.status).toBeUndefined();
	expect(setFlash).not.toHaveBeenCalled();
	if (withoutRecord.includes(load)) return;
	const shown = load === mapping ? part : record;
	expect(Object.values(result)).toContainEqual(expect.objectContaining(shown));
});

it.each(pages)('/%s: says nothing on the way to the second factor', async (path, load, page) => {
	const parent = async () => redirect(302, '/setup-mfa');
	const { result } = await open(load, `/${path}/${id}${page}`, () => refusal(404), {
		parent,
		parts: () => refusal(404)
	});
	expect(result).toMatchObject({ status: 302, location: '/setup-mfa' });
	expect(setFlash).not.toHaveBeenCalled();
});

it.each(pages)('/%s: leads to the sign-in after a session has ended', async (path, load, page) => {
	const parent = async () => redirect(302, '/login');
	const { result } = await open(load, `/${path}/${id}${page}`, () => refusal(401), {
		parent,
		parts: () => refusal(401)
	});
	expect(result).toMatchObject({ status: 302, location: '/login' });
	expect(setFlash).not.toHaveBeenCalled();
});

it('a DORA report leads to the sign-in too, although no module is on without a session', async () => {
	const parent = async () => redirect(302, '/login');
	const setting = { parent, flags: { dora: false } };
	const { result } = await open(dora, `/dora-incident-reports/${id}`, () => refusal(401), setting);
	expect(result).toMatchObject({ status: 302, location: '/login' });
});

it.each(pages)('/%s: leads a vendor to the dashboard', async (path, load, page) => {
	const setting = { vendor: true, parts: () => refusal(404) };
	const { result } = await open(load, `/${path}/${id}${page}`, () => refusal(404), setting);
	expect(result).toMatchObject({ status: 302, location: '/auditee-dashboard' });
	expect(setFlash).toHaveBeenCalledOnce();
});

it.each(pages)('/%s: names the chosen domain', async (path, load, page) => {
	await open(load, `/${path}/${id}${page}`, () => refusal(404), {
		focus: id,
		flags: { focus_mode: true },
		parts: () => refusal(404)
	});
	expect(setFlash.mock.calls[0][0].message).toBe('objectNotReachableFromCurrentFocus');
});

it('leaves no answer unread, which would end the process', async () => {
	const parts = () => webPage(500);
	for (const load of [flash, table, framework]) {
		const { asked } = await open(load, `/x/${id}`, () => webPage(404), { parts });
		expect(asked.length).toBeGreaterThan(1);
		for (const answer of asked) await expect(answer.text()).rejects.toThrow();
	}
});

it('the report of a framework brings its title along, before the report itself is there', async () => {
	const record = () => Response.json({ name: 'ISO 27001' });
	const { result } = await open(frameworkReport, `/frameworks/${id}/report`, record);
	expect(result.title).toBe('ISO 27001 · frameworkReport');
});

it('a mapping with a missing framework is no deleted one', async () => {
	const { result } = await open(
		mapping,
		`/experimental/mapping/${id}`,
		() => Response.json(record),
		{
			parts: () => refusal(404)
		}
	);
	await expect(result.tableData).rejects.toThrow('404');
	expect(result.location).toBeUndefined();
	expect(setFlash).not.toHaveBeenCalled();
});

it('does not make the layout of a matrix load again on every navigation', async () => {
	const read = vi.fn();
	const event = {
		params: { id },
		get url() {
			read();
			return new URL('https://localhost');
		},
		fetch: async () => Response.json(record)
	};
	await (matrix as any)(event);
	await (library as any)(event);
	expect(read).not.toHaveBeenCalled();
});
