import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { baseLocale, overwriteGetLocale } from '#paraglide/runtime.js';
import { safeTranslate } from '#lib/utils/i18n.js';
import { modelSchema } from '#lib/utils/schemas.js';
import { currencyLabel } from './currencyNames';
import { errorText, errorTitle } from './errorWords';
import { flowWords } from './flowWords';
import { selectWords } from './selectWords';
import { tagWord } from './tagWords';
import { titleOf } from './titles';
import { unitWord } from './widgetWords';

const PAGES = 'src/routes/(app)/(internal)';
const PARTS = 'src/lib/components';

const speak = (locale: 'en' | 'fr' | 'de') => overwriteGetLocale(() => locale);
afterEach(() => overwriteGetLocale(() => baseLocale));

const read = (path: string): string => readFileSync(join(process.cwd(), path), 'utf8');
const messages = (locale: string): Record<string, unknown> =>
	JSON.parse(read(`messages/${locale}.json`));

/** The text that a form shows below a field. */
function shown(schema: z.ZodType, value: unknown): string {
	const checked = schema.safeParse(value);
	return safeTranslate(checked.error?.issues[0]?.message ?? 'no error');
}
const field = (model: string, name: string): z.ZodType =>
	modelSchema(model).shape[name] as unknown as z.ZodType;

it('gives the fields of a record that only the server names a name', () => {
	const codes = [
		'display_title',
		'aggregation_display',
		'chart_type_display',
		'time_range_display',
		'target_object_name',
		'target_content_type',
		'target_content_type_display',
		'is_text_widget',
		'is_custom_metric',
		'is_builtin_metric',
		'is_user_authored',
		'is_preferred'
	];
	for (const locale of ['en', 'fr'] as const) {
		speak(locale);
		for (const code of codes) expect(safeTranslate(code)).not.toBe(code);
	}
	expect(safeTranslate('is_builtin_metric')).toBe('Est une métrique intégrée');
});

describe('messages of the form checks', () => {
	it('says in French what is wrong with a link', () => {
		speak('fr');
		for (const model of ['applied-controls', 'evidences', 'assets'])
			expect(shown(field(model, model === 'assets' ? 'reference_link' : 'link'), 'abc')).toBe(
				'Laissez le lien vide ou saisissez une URL valide qui commence par « http »'
			);
	});

	it('keeps the English text of a wrong link', () => {
		speak('en');
		expect(shown(field('applied-controls', 'link'), 'abc')).toBe(
			"Link must be either empty or a valid URL starting with 'http'"
		);
	});

	const cases: [string, z.ZodType, unknown, string, string][] = [
		['number', z.number().min(1), 0, 'Saisissez une valeur supérieure ou égale à 1.', '>=1'],
		['number', z.number().max(9), 10, 'Saisissez une valeur inférieure ou égale à 9.', '<=9'],
		['number', z.number(), 'a', 'Saisissez un nombre.', 'expected number'],
		['number', z.number().positive(), 0, 'Saisissez une valeur supérieure à 0.', '>0'],
		['text', z.string(), undefined, 'Ce champ est obligatoire.', 'expected string'],
		['text', z.string().min(1), '', 'Ce champ est obligatoire.', '>=1'],
		['text', z.string().min(8), 'a', 'Saisissez au moins 8 caractères.', '>=8'],
		['text', z.string().max(2), 'abc', 'Saisissez 2 caractères au maximum.', '<=2'],
		['email', z.string().email(), 'a', 'Saisissez une adresse e-mail valide.', 'email address'],
		['date', z.iso.date(), 'a', 'Saisissez une date valide.', 'Invalid ISO date'],
		['choice', z.enum(['a', 'b']), 'c', 'Choisissez une des options proposées.', 'Invalid option'],
		['list', z.array(z.string()).min(1), [], 'Nombre minimum de choix : 1.', '>=1']
	];
	it.each(cases)('%s: French words, English unchanged', (_name, schema, value, french, english) => {
		speak('fr');
		expect(shown(schema, value)).toBe(french);
		speak('en');
		expect(shown(schema, value)).toContain(english);
	});

	it('leaves the text of a schema alone', () => {
		speak('fr');
		expect(shown(z.string({ error: 'forkNameMissing' }), undefined)).toBe('Saisissez un nom.');
	});
});

describe('words of the pages in French', () => {
	it('names the units of the server, and keeps the ones people add', () => {
		speak('fr');
		expect(unitWord('hours')).toBe('heures');
		expect(unitWord('events per second')).toBe('événements par seconde');
		expect(unitWord('tickets')).toBe('tickets');
		expect(unitWord('%')).toBe('%');
		speak('en');
		for (const unit of ['count', 'users', 'bytes', 'percentage', 'days', 'hours'])
			expect(unitWord(unit)).toBe(unit);
		speak('de');
		expect(unitWord('days')).toBe('tage');
		expect(unitWord('hours')).toBe('stunden');
		expect(unitWord('events per second')).toBe('events per second');
	});

	it('uses one word for a unit everywhere in a widget', () => {
		const widget = read(`${PARTS}/Chart/DashboardWidgetChart.svelte`);
		expect(widget).not.toMatch(/safeTranslate\(unit/);
		expect(widget.match(/unitWord\(unitSymbol\)/g)).toHaveLength(3);
	});

	it('explains an error page', () => {
		speak('fr');
		expect(errorTitle(404)).toBe('Erreur 404');
		expect(errorText('Not Found')).toBe('Page introuvable');
		expect(errorText('Error fetching the PDF file')).toBe(
			'Le fichier PDF n’a pas pu être récupéré'
		);
		expect(errorText('Failed to load kanban counts')).toBe('Le chargement a échoué.');
		expect(errorText('Portal not found')).toBe('Introuvable');
		expect(errorText('Missing rev')).toBe('Cette demande n’est pas valide.');
		expect(errorText('from the server')).toBe('from the server');
		expect(errorText(undefined)).toBeUndefined();
		speak('en');
		expect(errorTitle(404)).toBe('Error 404');
		for (const text of ['Not Found', 'Not found', 'Internal Error', 'Missing rev'])
			expect(errorText(text)).toBe(text);
	});

	it('keeps the detail of an error in a language without these texts', () => {
		speak('de');
		for (const text of [
			'Missing compliance_assessment parameter',
			'Failed to load kanban counts',
			'Portal not found',
			'Error fetching the PDF file',
			'Not Found'
		])
			expect(errorText(text)).toBe(text);
		expect(errorText('Permission denied')).not.toBe('Permission denied');
	});

	it('names the pages that open without a title', () => {
		speak('fr');
		const page = (name: string) => titleOf(`/(app)/(internal)/experimental/${name}`, {});
		expect(page('analytics-export')).toBe('Export des analytiques');
		expect(page('domain-tree')).toBe('Arbre de conformité des domaines');
	});

	it('names currencies', () => {
		const dollar = { label: 'US Dollar ($)', value: '$' };
		expect(currencyLabel(dollar, 'fr')).toBe('Dollar des États-Unis ($)');
		expect(currencyLabel({ label: 'Swiss Franc (CHF)', value: 'CHF' }, 'fr')).toBe(
			'Franc suisse (CHF)'
		);
		expect(currencyLabel(dollar, 'en')).toBe('US Dollar ($)');
		expect(currencyLabel({ label: 'Points', value: '**' }, 'fr')).toBe('Points');
	});

	it('gives the libraries their words', () => {
		speak('fr');
		expect(flowWords()['controls.zoomIn.ariaLabel']).toBe('Zoom avant');
		expect(
			flowWords()['node.a11yDescription.ariaLiveMessage']({ direction: 'up', x: 1, y: 2 })
		).toBe('Nœud déplacé vers le haut. Nouvelle position, x : 1, y : 2');
		expect(selectWords().removeAllTitle).toBe('Tout retirer');
		expect(tagWord('evidences')).toBe('preuves');
		speak('en');
		expect(flowWords()['controls.zoomIn.ariaLabel']).toBe('Zoom In');
		expect(selectWords()).toMatchObject({
			removeAllTitle: 'Remove all',
			removeBtnTitle: 'Remove',
			disabledInputTitle: 'This input is disabled',
			noMatchingOptionsMsg: 'No matching options'
		});
		expect(tagWord('evidences')).toBe('evidences');
	});
});

describe('message files', () => {
	it('have a French text for every text of the fork', () => {
		const [en, fr] = [messages('en'), messages('fr')];
		const own = Object.keys(en).filter((key) => key.startsWith('fork'));
		expect(own.length).toBeGreaterThan(300);
		expect(own.filter((key) => !fr[key])).toEqual([]);
	});

	it('keep a sign on the line of its word', () => {
		// Older texts of the fork. They still have ordinary spaces.
		const older =
			/^fork(FormCheck|SelectRow|EditName|MoveToExpected|RemoveNamed|Sso|RiskReduction|Work|Mfa|RequestCount)/;
		const loose = Object.entries(messages('fr')).filter(
			([key, text]) =>
				key.startsWith('fork') && !older.test(key) && / [:;!?%»]|« /.test(String(text))
		);
		expect(loose).toEqual([]);
	});
});

// The folder above the pages is not everywhere where these tests run.
describe.skipIf(!existsSync(join(process.cwd(), '../PATCHES.md')))('PATCHES.md', () => {
	it('gives each patch the number of files in its list', () => {
		const patches = read('../PATCHES.md')
			.split(/^## (?=\d+\. )/m)
			.slice(1);
		const wrong = patches.flatMap((patch) => {
			const said = patch.match(/^- State: made, (\d+) files/m)?.[1];
			const files = patch
				.match(/^```text\r?\n([\s\S]*?)^```/m)?.[1]
				.trim()
				.split('\n').length;
			return said && Number(said) !== files
				? [`${patch.split('\n')[0]}: ${said}, not ${files}`]
				: [];
		});
		expect(wrong).toEqual([]);
	});
});

/** Repaired screens: a label, hint or title that stands there in English is a new fault. */
const REPAIRED = [
	`${PAGES}/experimental/+page.svelte`,
	`${PAGES}/experimental/batch-create/+page.svelte`,
	`${PAGES}/experimental/control-reliance/+page.svelte`,
	`${PAGES}/experimental/domain-tree/+page.svelte`,
	`${PAGES}/experimental/questionnaire-autopilot/+page.svelte`,
	`${PAGES}/experimental/questionnaire-autopilot/[id=uuid]/+page.svelte`,
	`${PAGES}/experimental/evidence-multifile/+page.svelte`,
	`${PAGES}/experimental/calendar-activity/+page.svelte`,
	`${PAGES}/experimental/ordered-list/+page.svelte`,
	`${PAGES}/experimental/loss-exceedance/+page.svelte`,
	`${PARTS}/DataViz/RingTree/RingTree.svelte`,
	`${PAGES}/experimental/asset-map/+page.svelte`,
	`${PAGES}/experimental/asset-map/AssetMap.svelte`,
	`${PAGES}/experimental/asset-map/MapNode.svelte`,
	`${PAGES}/experimental/asset-board/+page.svelte`,
	`${PAGES}/experimental/asset-board/AssetBoard.svelte`,
	`${PAGES}/experimental/asset-board/AssetNode.svelte`,
	`${PAGES}/experimental/asset-board/GhostNode.svelte`,
	`${PAGES}/reports/dora-roi/+page.svelte`,
	`${PAGES}/analytics/+page.svelte`,
	`${PARTS}/AssetGraph/AssetEdge.svelte`,
	`${PARTS}/DataViz/GraphExplorer.svelte`,
	`${PARTS}/Modals/ProblematicScenariosModal.svelte`
];

describe('repaired screens', () => {
	it.each(REPAIRED)('%s has no fixed text', (path) => {
		const markup = read(path)
			.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, '')
			.replace(/=>/g, '');
		const labels = [
			...markup.matchAll(/\s(?:aria-label|title|desc|placeholder|alt)="([^"]*[A-Za-z]{3}[^"]*)"/g)
		].map((found) => found[1]);
		const words = [...markup.matchAll(/>\s*([A-Z][a-z]+(?: [a-z]+)*[^<>{}]*)</g)].map((found) =>
			found[1].trim()
		);
		expect([...labels, ...words]).toEqual([]);
	});
});
