import { expect, it } from 'vitest';
import { syncBreadcrumbsToCurrentUrl, type Breadcrumb } from '#lib/utils/breadcrumbs.js';
import { belowReports } from './reportPath';

const home = { label: 'Home', href: '/' };
const reports = { label: 'reports', href: '/reports' };
const soa = { label: 'SoA', href: '/reports/soa' };
const results = { label: 'SoA', href: '/reports/soa/results?compliance_assessment=1' };

const open = (trail: Breadcrumb[], to: Breadcrumb, fresh = false) => {
	const path = to.href!.split('?')[0];
	return belowReports(syncBreadcrumbsToCurrentUrl(trail, path, to.href!, to.label, fresh), path);
};

it('names a report once, with Reports before it', () => {
	const chosen = open([home, reports], soa);
	expect(chosen).toEqual([home, reports, soa]);
	const shown = open(chosen, results);
	expect(shown).toEqual([home, reports, results]);
	expect(open(shown, soa)).toEqual([home, reports, soa]);
	expect(open(shown, results, true)).toEqual([home, reports, results]);
});

it('puts Reports before a report that was opened by its address', () => {
	expect(open([home], results, true)).toEqual([home, reports, results]);
	expect(open(open([home], soa, true), results)).toEqual([home, reports, results]);
});

it('keeps the audit from which the report was opened', () => {
	const audit = { label: 'Audit', href: '/compliance-assessments/1' };
	expect(open(open([home, audit], soa), results)).toEqual([home, audit, results]);
});

it('leaves all other pages alone', () => {
	const trail = [home, reports];
	expect(belowReports(trail, '/reports')).toBe(trail);
	expect(belowReports([home, soa, home], '/assets')).toEqual([home, soa, home]);
});
