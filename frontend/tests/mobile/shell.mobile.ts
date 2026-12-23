import { expect, test, type Page } from '@playwright/test';

// The off-canvas drawer only exists below lg
test.skip(({ viewport }) => (viewport?.width ?? 0) >= 1024, 'below lg only');

async function open(page: Page, path = '/my-profile') {
	await page.goto(path);
	await expect(page).toHaveURL(new RegExp(`${path}$`)); // not redirected to /login
	await page.locator('body[data-hydrated="true"]').waitFor();
}

test('the drawer has its own close button and gives focus back', async ({ page }) => {
	await open(page);
	const hamburger = page.getByTestId('sidebar-hamburger-btn');
	const close = page.getByTestId('sidebar-close-btn');
	await expect(close).not.toBeInViewport();
	await hamburger.click();
	await expect(close).toBeInViewport();
	await expect(close).toBeFocused();
	await close.click();
	await expect(close).not.toBeInViewport();
	await expect(hamburger).toBeFocused();
});

test('closing the drawer also closes its More menu', async ({ page }) => {
	await open(page);
	const hamburger = page.getByTestId('sidebar-hamburger-btn');
	await hamburger.click();
	await page.getByTestId('sidebar-more-btn').click();
	await expect(page.getByTestId('sidebar-more-panel')).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(hamburger).toHaveAttribute('aria-expanded', 'false');
	await hamburger.click();
	await expect(page.getByTestId('sidebar-close-btn')).toBeInViewport();
	await expect(page.getByTestId('sidebar-more-panel')).toHaveCount(0);
});

test('the guided tour closes the drawer for steps on the page', async ({ page }) => {
	await open(page, '/folders');
	await page.getByRole('button', { name: /get started/i }).click();
	await page.getByRole('button', { name: /guided tour/i }).click();
	const hamburger = page.getByTestId('sidebar-hamburger-btn');
	const next = page.locator('.driver-popover-next-btn');
	await expect(next).toBeVisible();

	let pageSteps = 0;
	for (let step = 0; step < 30; step++) {
		const target = await page.evaluate(() => {
			const element = document.querySelector('.driver-active-element');
			if (!element || element.id === 'driver-dummy-element') return 'none';
			return element.closest('#app-sidebar') ? 'drawer' : 'page';
		});
		if (target !== 'none') {
			await expect(hamburger).toHaveAttribute(
				'aria-expanded',
				target === 'drawer' ? 'true' : 'false'
			);
		}
		if (target === 'page') {
			pageSteps++;
			expect(
				await page.evaluate(
					() => !!document.querySelector('.driver-active-element')?.closest('[inert]')
				)
			).toBe(false);
		}
		await next.click();
		await page.waitForTimeout(700); // driver.js animation
		if (!(await next.isVisible())) break;
	}
	expect(pageSteps).toBeGreaterThan(0);
	await expect(page.locator('.driver-popover')).toHaveCount(0);
	await expect(hamburger).toHaveAttribute('aria-expanded', 'false');
});
