/** The small labels on the cards of the experiments page, in the language of the person. */
import { m } from '#paraglide/messages.js';

const TAGS: Record<string, () => string> = {
	analysis: m.forkTagAnalysis,
	assets: m.forkTagAssets,
	entities: m.forkTagEntities,
	bulk: m.forkTagBulk,
	evidences: m.forkTagEvidences,
	upload: m.forkTagUpload,
	mapping: m.forkTagMapping,
	agentic: m.forkTagAgentic,
	'vendor-due-diligence': m.forkTagVendorDueDiligence,
	graph: m.forkTagGraph,
	canvas: m.forkTagCanvas,
	dependencies: m.forkTagDependencies,
	analytics: m.forkTagAnalytics,
	reporting: m.forkTagReporting,
	controls: m.forkTagControls,
	domains: m.forkTagDomains
};

export const tagWord = (tag: string): string => (Object.hasOwn(TAGS, tag) ? TAGS[tag]() : tag);
