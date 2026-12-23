import { expect, test, type Page } from '@playwright/test';

// Chromium refuses to register a service worker behind an untrusted certificate,
// even with ignoreHTTPSErrors, so the self-signed test proxy needs this flag.
test.use({ launchOptions: { args: ['--ignore-certificate-errors'] } });

// Playwright only supports service workers in Chromium.
test.skip(({ browserName }) => browserName !== 'chromium', 'service workers: Chromium only');

/** Opens a page and waits until the service worker is active and controls it. */
async function openControlled(page: Page, path = '/my-profile') {
	await page.goto(path);
	await expect(page).toHaveURL(new RegExp(`${path}$`)); // not redirected to /login
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready;
		if (navigator.serviceWorker.controller) return;
		await new Promise((resolve) =>
			navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true })
		);
	});
}

const cachedPaths = (page: Page) =>
	page.evaluate(async () => {
		const paths: string[] = [];
		for (const name of await caches.keys()) {
			for (const request of await (await caches.open(name)).keys()) {
				const url = new URL(request.url);
				paths.push(url.pathname + url.search);
			}
		}
		return paths;
	});

test('the app is installable', async ({ page }) => {
	test.skip(!!process.env.MOBILE_ENTERPRISE, 'the manifest belongs to the Community Edition');
	await openControlled(page);
	const session = await page.context().newCDPSession(page);
	const manifest = await session.send('Page.getAppManifest');
	expect(manifest.errors).toEqual([]);
	expect(manifest.url).toMatch(/\/manifest\.webmanifest$/);

	const { icons } = JSON.parse(manifest.data ?? '{}') as {
		icons: { src: string; sizes: string; type: string }[];
	};
	expect(icons.length).toBeGreaterThan(0);
	for (const icon of icons) {
		const size = await page.evaluate(async (src) => {
			const image = new Image();
			image.src = src;
			await image.decode();
			return `${image.naturalWidth}x${image.naturalHeight}`;
		}, icon.src);
		expect(size, icon.src).toBe(icon.sizes);
	}

	const { installabilityErrors } = await session.send('Page.getInstallabilityErrors');
	// Playwright contexts are incognito, which is the only accepted reason.
	expect(installabilityErrors.map((e) => e.errorId).filter((id) => id !== 'in-incognito')).toEqual(
		[]
	);
});

test('only the offline page is ever cached', async ({ page }) => {
	await openControlled(page);
	for (const path of ['/applied-controls', '/risk-assessments', '/analytics']) {
		await page.goto(path);
		await page.locator('body[data-hydrated="true"]').waitFor();
	}
	// Client-side navigation and direct requests, both through the controlled page
	await page.evaluate(async () => {
		await fetch('/fe-api/waiting-risk-acceptances').catch(() => {});
		await fetch('/applied-controls/__data.json').catch(() => {});
	});
	const paths = await cachedPaths(page);
	expect(paths).toEqual(['/offline.html']);
});

test('offline shows the offline page and recovers', async ({ page, context }) => {
	await openControlled(page);
	await context.setOffline(true);
	await page.goto('/applied-controls');
	await expect(page.getByRole('heading', { name: 'You are offline' })).toBeVisible();
	await expect(page).toHaveURL(/\/applied-controls$/);

	await context.setOffline(false);
	await page.getByRole('button', { name: 'Retry' }).click();
	await expect(page.getByRole('heading', { name: 'You are offline' })).toBeHidden();
	await page.locator('body[data-hydrated="true"]').waitFor();
	await expect(page).toHaveURL(/\/applied-controls$/);
});

test('offline never shows data from an earlier visit', async ({ page, context }) => {
	await openControlled(page, '/applied-controls');
	await context.setOffline(true);
	await page.reload();
	await expect(page.getByRole('heading', { name: 'You are offline' })).toBeVisible();
	const results = await page.evaluate(() =>
		Promise.all(
			['/fe-api/waiting-risk-acceptances', '/applied-controls/__data.json', '/api/folders/'].map(
				(path) =>
					fetch(path).then(
						() => 'answered',
						() => 'failed'
					)
			)
		)
	);
	expect(results).toEqual(['failed', 'failed', 'failed']);
});
