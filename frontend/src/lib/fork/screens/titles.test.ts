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

it('leaves all other pages alone', () => {
	expect(titleOf(analysis, { bia: { name: 'x' } })).toBeUndefined();
	expect(titleOf(null, {})).toBeUndefined();
});
