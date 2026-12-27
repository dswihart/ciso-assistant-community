import { expect, it } from 'vitest';
import { titleOf } from './titles';

const inside = '/(app)/(internal)';
const analysis = `${inside}/business-impact-analysis/[id=uuid]`;

it('gives the pages of an impact analysis a title of their own', () => {
	const titles = ['visual', 'dependencies', 'report'].map((page) =>
		titleOf(`${analysis}/${page}`, { bia: { name: 'Payroll' } })
	);
	expect(titles).toEqual(['Impact over time', 'Dependencies chain', 'Report: Payroll']);
});

it('names a document page after its record', () => {
	const data = { container: { name: 'Backup rules' }, policy: { name: 'Backup policy' } };
	expect(titleOf(`${inside}/document-containers/[id=uuid]/document`, data)).toBe('Backup rules');
	expect(titleOf(`${inside}/policies/[id=uuid]/document`, data)).toBe('Backup policy');
});

it('names the pages that open from a button of a list', () => {
	const titles = [
		'applied-controls/flash-mode',
		'applied-controls/kanban-mode',
		'applied-controls/analytics',
		'documents/new',
		'task-templates/analytics',
		'reports/soa',
		'reports/soa/results',
		'reports/dora-roi',
		'quantitative-risk-studies/[id=uuid]/key-metrics'
	].map((page) => titleOf(`${inside}/${page}`, {}));
	expect(titles).toEqual([
		'Flash mode',
		'Kanban mode',
		'Applied controls analytics',
		'New document',
		'Tasks analytics',
		'Statement of Applicability',
		'Statement of Applicability',
		'DORA Register of Information',
		'Key metrics'
	]);
});

it('leaves all other pages alone', () => {
	expect(titleOf(analysis, { bia: { name: 'x' } })).toBeUndefined();
	expect(titleOf(null, {})).toBeUndefined();
});
