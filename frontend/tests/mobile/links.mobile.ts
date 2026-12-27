import { expect, test, type Page } from '@playwright/test';

// A control that is made in a dialog on an edit page is linked at once. When the person takes it
// out of the list again and saves, the link has to go.
// This writes data. It needs the id of a record of a demo domain, without linked controls:
// SAVES_REQUIREMENT, SAVES_RISK.
const pages = [
	{ at: 'requirement-assessments', id: process.env.SAVES_REQUIREMENT, tab: 'applied-controls-tab' },
	{ at: 'risk-scenarios', id: process.env.SAVES_RISK }
];

const list = (page: Page) => page.getByTestId('form-input-applied-controls').first();
const linked = (page: Page) => list(page).locator('button.remove');

for (const { at, id, tab } of pages) {
	test.describe(at, () => {
		test.skip(!id, 'no record given');
		test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, 'one browser is enough');

		async function open(page: Page) {
			await page.goto(`/${at}/${id}/edit`);
			await page.locator('body[data-hydrated="true"]').waitFor();
			if (tab) await page.getByTestId(tab).click();
			await expect(list(page)).toBeVisible();
		}

		test('a new control that is taken out again does not stay linked', async ({ page }) => {
			await open(page);
			await expect(linked(page)).toHaveCount(0);
			await list(page)
				.locator('xpath=ancestor::*[.//button[.//i[contains(@class,"fa-plus")]]][1]')
				.locator('button:has(i.fa-plus)')
				.first()
				.click();
			const dialog = page.locator('.modal-example-form');
			await dialog.getByTestId('form-input-name').fill(`Made in a dialog ${Date.now()}`);
			await dialog.getByTestId('save-button').click();
			await expect(dialog).toHaveCount(0);
			await expect(linked(page)).toHaveCount(1);

			await linked(page).click();
			await expect(linked(page)).toHaveCount(0);
			const saved = page.waitForResponse((r) => /\/edit\?\/update/.test(r.url()));
			await page.getByTestId('save-button').first().click();
			expect((await saved).ok()).toBe(true);
			await page.waitForLoadState('networkidle');

			await open(page);
			await page.waitForLoadState('networkidle');
			await expect(linked(page)).toHaveCount(0);
		});
	});
}
