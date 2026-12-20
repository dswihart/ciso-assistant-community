import { test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import {
	CREATE_MODAL_MODELS,
	DETAIL_SUFFIXES,
	STATIC_ROUTES,
	URL_MODELS,
	slugOf
} from './routes';

const UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const SHOTS = process.env.MOBILE_SHOTS_DIR ?? 'tests/mobile/screenshots';

const FREEZE = `
	*, *::before, *::after {
		animation-duration: 0s !important;
		animation-delay: 0s !important;
		transition-duration: 0s !important;
		transition-delay: 0s !important;
		caret-color: transparent !important;
	}
`;

type Issues = { console: string[]; http5xx: string[]; pageerrors: string[] };

function watch(page: Page): Issues {
	const issues: Issues = { console: [], http5xx: [], pageerrors: [] };
	page.on('console', (msg) => {
		if (msg.type() === 'error') issues.console.push(msg.text().slice(0, 300));
	});
	page.on('pageerror', (err) => issues.pageerrors.push(String(err).slice(0, 300)));
	page.on('response', (res) => {
		if (res.status() >= 500) issues.http5xx.push(`${res.status()} ${res.url()}`.slice(0, 300));
	});
	return issues;
}

function log(info: TestInfo, entry: Record<string, unknown>) {
	const dir = path.join(SHOTS, info.project.name);
	mkdirSync(dir, { recursive: true });
	appendFileSync(path.join(dir, '_report.jsonl'), JSON.stringify(entry) + '\n');
}

async function settle(page: Page) {
	await page.locator('body[data-hydrated="true"]').waitFor({ timeout: 15000 }).catch(() => {});
	await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
	await page.addStyleTag({ content: FREEZE }).catch(() => {});
}

async function shoot(page: Page, info: TestInfo, slug: string, fullPage = true) {
	const dir = path.join(SHOTS, info.project.name);
	mkdirSync(dir, { recursive: true });
	await page.screenshot({ path: path.join(dir, `${slug}.png`), fullPage });
}

/** goto + settle + screenshot; never throws. Returns final URL or null. */
async function capture(page: Page, info: TestInfo, url: string, slug: string, kind: string) {
	const issues = watch(page);
	const entry: Record<string, unknown> = { kind, url, slug };
	try {
		const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
		entry.status = res?.status();
		await settle(page);
		entry.finalUrl = page.url().replace(/^https?:\/\/[^/]+/, '');
		// horizontal overflow in CSS px (0 = fits); recorded, not asserted
		entry.overflowX = await page
			.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
			.catch(() => null);
		await shoot(page, info, slug);
		entry.shot = true;
	} catch (e) {
		entry.error = String(e).slice(0, 300);
		try {
			await shoot(page, info, slug, false);
			entry.shot = true;
		} catch {
			entry.shot = false;
		}
	}
	entry.consoleErrors = issues.console;
	entry.pageErrors = issues.pageerrors;
	entry.http5xx = issues.http5xx;
	log(info, entry);
}

async function tryClick(loc: Locator, note: string[]) {
	try {
		await loc.click({ timeout: 5000 });
	} catch {
		note.push('normal click failed (obscured or outside viewport), used DOM click');
		await loc.evaluate((el) => (el as HTMLElement).click(), undefined, { timeout: 5000 });
	}
}

const idCache = new Map<string, string | null>();

async function resolveId(page: Page, model: string): Promise<string | null> {
	if (idCache.has(model)) return idCache.get(model)!;
	let id: string | null = null;
	try {
		await page.goto(`/${model}`, { waitUntil: 'domcontentloaded', timeout: 45000 });
		await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
		const links = page.locator(`a[href^="/${model}/"]`);
		await links.first().waitFor({ timeout: 10000 }).catch(() => {});
		const hrefs = await links
			.evaluateAll((els) => els.map((e) => e.getAttribute('href') ?? ''));
		const re = new RegExp(`^/${model}/(${UUID})`);
		for (const h of hrefs) {
			const m = re.exec(h);
			if (m) {
				id = m[1];
				break;
			}
		}
	} catch {
		id = null;
	}
	if (id) idCache.set(model, id);
	return id;
}

test.describe('lists', () => {
	for (const model of URL_MODELS) {
		test(`list: ${model}`, async ({ page }, info) => {
			await capture(page, info, `/${model}`, `list__${model}`, 'list');
		});
	}
});

test.describe('static routes', () => {
	for (const route of STATIC_ROUTES) {
		test(`static: ${route}`, async ({ page }, info) => {
			await capture(page, info, route, `static__${slugOf(route)}`, 'static');
		});
	}
});

test.describe('details', () => {
	for (const model of URL_MODELS) {
		const suffixes = ['', ...(DETAIL_SUFFIXES[model] ?? [])];
		for (const suffix of suffixes) {
			const label = `/${model}/{id}${suffix ? '/' + suffix : ''}`;
			test(`detail: ${label}`, async ({ page }, info) => {
				const id = await resolveId(page, model);
				const slug = `detail__${model}${suffix ? '__' + slugOf(suffix) : ''}`;
				if (!id) {
					log(info, { kind: 'detail', url: label, slug, skipped: 'no rows in list page' });
					test.skip(true, `no rows for ${model}`);
					return;
				}
				await capture(page, info, `/${model}/${id}${suffix ? '/' + suffix : ''}`, slug, 'detail');
			});
		}
	}
});

test.describe('chrome', () => {
	test('sidebar closed + opened', async ({ page }, info) => {
		const entry: Record<string, unknown> = { kind: 'sidebar', slug: 'sidebar' };
		try {
			await page.goto('/', { waitUntil: 'domcontentloaded' });
			await settle(page);
			await shoot(page, info, 'sidebar__initial', false);
			const toggle = page.getByTestId('sidebar-toggle-btn');
			if (await toggle.isVisible().catch(() => false)) {
				const notes: string[] = [];
				await tryClick(toggle, notes);
				entry.notes = notes;
				await page.waitForTimeout(600);
				await shoot(page, info, 'sidebar__after-toggle', false);
				await tryClick(toggle, notes).catch(() => {});
				await page.waitForTimeout(600);
				await shoot(page, info, 'sidebar__after-toggle-2', false);
			} else {
				entry.note = 'no sidebar toggle visible at this viewport';
			}
			const palette = page.getByTestId('command-palette-trigger');
			if (await palette.isVisible().catch(() => false)) {
				await tryClick(palette, []);
				await page.waitForTimeout(600);
				await shoot(page, info, 'command-palette', false);
			}
		} catch (e) {
			entry.error = String(e).slice(0, 300);
		}
		log(info, entry);
	});
});

test.describe('create modals', () => {
	for (const model of CREATE_MODAL_MODELS) {
		test(`modal: ${model}`, async ({ page }, info) => {
			const entry: Record<string, unknown> = { kind: 'modal', url: `/${model}`, slug: `modal__${model}` };
			try {
				await page.goto(`/${model}`, { waitUntil: 'domcontentloaded', timeout: 45000 });
				await settle(page);
				// sidebar starts open on mobile and covers content: close it first
				const toggle = page.getByTestId('sidebar-toggle-btn');
				if (await toggle.isVisible().catch(() => false)) {
					await tryClick(toggle, []).catch(() => {});
					await page.waitForTimeout(500);
				}
				const add = page.getByTestId('add-button').first();
				if (!(await add.isVisible().catch(() => false))) {
					entry.skipped = 'no add-button';
				} else {
					await tryClick(add, []);
					await page.waitForSelector('[role="dialog"], [data-testid="modal-title"]', {
						timeout: 10000
					});
					await page.waitForTimeout(1000);
					await shoot(page, info, `modal__${model}`, false);
					entry.shot = true;
				}
			} catch (e) {
				entry.error = String(e).slice(0, 300);
				await shoot(page, info, `modal__${model}`, false).catch(() => {});
			}
			log(info, entry);
		});
	}
});
