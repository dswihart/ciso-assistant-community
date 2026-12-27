// Titles for pages that bring none of their own.

import { m } from '#paraglide/messages.js';

const INSIDE = '/(app)/(internal)';
const ANALYSIS = `${INSIDE}/business-impact-analysis/[id=uuid]`;

const TITLES: Record<string, (data: any) => string | undefined> = {
	[`${ANALYSIS}/visual`]: () => m.impactOverTime(),
	[`${ANALYSIS}/dependencies`]: () => m.assetDependencies(),
	[`${ANALYSIS}/report`]: (data) => [m.report(), data.bia?.name].filter(Boolean).join(': '),
	[`${INSIDE}/document-containers/[id=uuid]/document`]: (data) => data.container?.name,
	[`${INSIDE}/policies/[id=uuid]/document`]: (data) => data.policy?.name,
	[`${INSIDE}/my-requests`]: () => m.myRequests(),
	[`${INSIDE}/requests`]: () => m.requests(),
	[`${INSIDE}/documents`]: () => m.documents(),
	[`${INSIDE}/entities/graph`]: () => m.forkEntityGraph(),
	[`${INSIDE}/experimental`]: () => m.experimental(),
	[`${INSIDE}/experimental/batch-create`]: () => m.forkLabBatch(),
	[`${INSIDE}/experimental/analytics-export`]: () => m.forkLabExport(),
	[`${INSIDE}/experimental/domain-tree`]: () => m.forkLabTree(),
	[`${INSIDE}/experimental/loss-exceedance`]: () => m.forkLossName(),
	[`${INSIDE}/experimental/calendar-activity`]: () => m.forkHeatTitle(),
	[`${INSIDE}/experimental/ordered-list`]: () => m.forkOrderTitle(),
	[`${INSIDE}/experimental/evidence-multifile`]: () => m.forkMultiTitle(),
	[`${INSIDE}/experimental/questionnaire-autopilot`]: () => m.forkLabAutopilot(),
	[`${INSIDE}/experimental/questionnaire-autopilot/[id=uuid]`]: (data) =>
		data.run?.title || data.run?.filename,
	[`${INSIDE}/dora-incident-reports/new`]: () => m.addDoraIncidentReport(),
	[`${INSIDE}/dora-incident-reports/[id=uuid]`]: () => m.doraIncidentReport(),
	[`${INSIDE}/reports/soa`]: () => m.statementOfApplicability(),
	[`${INSIDE}/reports/soa/results`]: () => m.statementOfApplicability(),
	[`${INSIDE}/reports/dora-roi`]: () => m.doraRegisterOfInformation(),
	[`${INSIDE}/search`]: () => m.search(),
	[`${INSIDE}/applied-controls/flash-mode`]: () => m.flashMode(),
	[`${INSIDE}/applied-controls/kanban-mode`]: () => m.kanbanMode(),
	[`${INSIDE}/applied-controls/analytics`]: () => m.appliedControlsAnalytics(),
	[`${INSIDE}/documents/new`]: () => m.addDocumentContainer(),
	[`${INSIDE}/task-templates/analytics`]: () => m.taskTemplatesAnalytics(),
	[`${INSIDE}/quantitative-risk-studies/[id=uuid]/key-metrics`]: () => m.keyMetrics()
};

export const titleOf = (route: string | null | undefined, data: any): string | undefined =>
	TITLES[route ?? '']?.(data ?? {});
