import { hrefPathname, type Breadcrumb } from '#lib/utils/breadcrumbs.js';

/**
 * The path line of a report. The page where it is chosen and the page that shows it have the same
 * name, so only the open one stands in the line. With nothing else before it, Reports does.
 */
export function belowReports(crumbs: Breadcrumb[], path: string): Breadcrumb[] {
	if (!path.startsWith('/reports/')) return crumbs;
	const before = crumbs
		.slice(0, -1)
		.filter((crumb) => !hrefPathname(crumb.href)?.startsWith('/reports/'));
	if (before.length < 2) before.push({ label: 'reports', href: '/reports' });
	return [...before, crumbs[crumbs.length - 1]];
}
