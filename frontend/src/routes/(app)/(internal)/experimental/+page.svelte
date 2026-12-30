<script lang="ts">
	import { page } from '$app/state';
	import Article from '#lib/components/DataViz/Article.svelte';
	import { pageTitle } from '#lib/utils/stores.js';
	import { m } from '#paraglide/messages.js';
	import { experimentalExtras } from '#lib/utils/experimental-extras.js';

	$pageTitle = m.experimental();
</script>

<div class="bg-surface-50-950 grid grid-cols-2 compact:grid-cols-1 p-4 gap-4 card">
	<Article
		title={m.requirementsExplorer()}
		desc={m.visualizeRequirements()}
		link="/requirement-assessments"
		tags={['analysis', 'audit']}
	/>
	<Article
		title={m.forkLabBatch()}
		desc={m.forkLabBatchText()}
		link="/experimental/batch-create"
		tags={['assets', 'entities', 'ebios-rm', 'bulk']}
	/>
	<Article
		title={m.bulkEvidenceUpload()}
		desc={m.forkLabEvidenceText()}
		link="/experimental/evidence-bulk-upload"
		tags={['evidences', 'bulk', 'upload']}
	/>
	<Article
		title={m.dataImportTitle()}
		desc={m.forkLabImportText()}
		link="/experimental/data-import"
		tags={['import', 'xlsx', 'mapping', 'prototype']}
	/>
	<!-- fork: its page asks the AI assistant -->
	{#if page.data.featureflags?.chat_mode}
		<Article
			title={m.forkLabAutopilot()}
			desc={m.forkLabAutopilotText()}
			link="/experimental/questionnaire-autopilot"
			tags={['agentic', 'questionnaire', 'vendor-due-diligence']}
		/>
	{/if}
	<Article
		title={m.forkLabBoard()}
		desc={m.forkLabBoardText()}
		link="/experimental/asset-board"
		tags={['assets', 'graph', 'canvas', 'prototype']}
	/>
	<Article
		title={m.forkLabMap()}
		desc={m.forkLabMapText()}
		link="/experimental/asset-map"
		tags={['assets', 'graph', 'dependencies', 'prototype']}
	/>
	<Article
		title={m.forkLabExport()}
		desc={m.forkLabExportText()}
		link="/experimental/analytics-export"
		tags={['analytics', 'export', 'xlsx', 'reporting']}
	/>
	<Article
		title={m.forkLabReliance()}
		desc={m.forkLabRelianceText()}
		link="/experimental/control-reliance"
		tags={['controls', 'analytics', 'prototype']}
	/>
	<Article
		title={m.forkLabTree()}
		desc={m.forkLabTreeText()}
		link="/experimental/domain-tree"
		tags={['PRO', 'audit', 'domains', 'analytics', 'prototype']}
	/>
	<Article
		title={m.prereadTitle()}
		desc={m.prereadDescription()}
		link="/experimental/auditor-preread"
		tags={['audit', 'iso27001', 'certification', 'prototype']}
	/>
	{#each experimentalExtras as extra (extra.link)}
		<Article title={extra.title} desc={extra.desc} link={extra.link} tags={extra.tags} />
	{/each}
	<!-- <Article -->
	<!-- 	title="Multi-file evidence (UX prototype)" -->
	<!-- 	desc="Imagine an evidence whose revisions hold multiple files at once. History timeline with file-level diff (added / removed / replaced / unchanged) and arbitrary revision compare. Static fake data, no backend." -->
	<!-- 	link="/experimental/evidence-multifile" -->
	<!-- 	tags={['evidences', 'history', 'ux', 'prototype']} -->
	<!-- /> -->
</div>
