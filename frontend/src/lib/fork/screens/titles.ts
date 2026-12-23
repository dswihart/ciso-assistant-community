// Titles for pages that bring none of their own.

import { m } from '#paraglide/messages.js';

const INSIDE = '/(app)/(internal)';
const ANALYSIS = `${INSIDE}/business-impact-analysis/[id=uuid]`;

const TITLES: Record<string, (data: any) => string | undefined> = {
	[`${ANALYSIS}/visual`]: () => m.impactOverTime(),
	[`${ANALYSIS}/dependencies`]: () => m.assetDependencies(),
	[`${ANALYSIS}/report`]: (data) => [m.report(), data.bia?.name].filter(Boolean).join(': '),
	[`${INSIDE}/document-containers/[id=uuid]/document`]: (data) => data.container?.name,
	[`${INSIDE}/policies/[id=uuid]/document`]: (data) => data.policy?.name
};

export const titleOf = (route: string | null | undefined, data: any): string | undefined =>
	TITLES[route ?? '']?.(data ?? {});
