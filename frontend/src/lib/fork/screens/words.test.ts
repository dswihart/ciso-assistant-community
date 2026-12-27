import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { baseLocale, overwriteGetLocale } from '#paraglide/runtime.js';
import { safeTranslate } from '#lib/utils/i18n.js';
import { chartTypeName, timeRangeName } from './widgetWords';

const models = readFileSync(join(process.cwd(), '../backend/metrology/models.py'), 'utf8');
/** The codes the server knows, read from its choices. */
const codes = (name: string): string[] => {
	const part = models.split(`class ${name}(models.TextChoices):`)[1].split('\n\n')[0];
	return [...part.matchAll(/= "(\w+)", _\(/g)].map((found) => found[1]);
};

describe('words of the server in French', () => {
	beforeAll(() => overwriteGetLocale(() => 'fr'));
	afterAll(() => overwriteGetLocale(() => baseLocale));

	it('has a name for every chart type and time range', () => {
		expect(chartTypeName('line')).toBe('Courbe');
		expect(timeRangeName('last_7_days')).toBe('7 derniers jours');
		for (const code of codes('ChartType')) expect(chartTypeName(code, 'none')).not.toBe('none');
		for (const code of codes('TimeRange')) expect(timeRangeName(code, 'none')).not.toBe('none');
	});

	it('shows the word of the server for a code it does not know', () => {
		expect(chartTypeName('funnel', 'Funnel')).toBe('Funnel');
		expect(timeRangeName('decade')).toBe('decade');
	});

	it.each([
		['No DPIA required', 'AIPD non requise'],
		['dashboardBuiltinWidget', 'Widget de tableau de bord'],
		['dashboardTextWidget', 'Widget de tableau de bord'],
		['branches', 'Filiales'],
		['editing_languages', 'Langues disponibles'],
		['Medium', 'Moyen'],
		['Protect', 'Protéger'],
		['published', 'Publiée'],
		['in_review', 'En révision'],
		['change_requested', 'Modification demandée']
	])('translates %s', (text, french) => {
		expect(safeTranslate(text)).toBe(french);
	});
});
