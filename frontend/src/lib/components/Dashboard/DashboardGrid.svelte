<script lang="ts">
	import DashboardWidgetChart from '#lib/components/Chart/DashboardWidgetChart.svelte';
	import { URL_MODEL_MAP } from '#lib/utils/crud.js';
	import { chartTypeName, timeRangeName } from '#lib/fork/screens/widgetWords.js';
	import { paperBands, paperCharts } from '#lib/fork/screens/paperDashboard.js';
	import '#lib/fork/screens/paperDashboard.css';
	import { m } from '#paraglide/messages.js';

	interface Props {
		widgets: any[];
	}

	let { widgets }: Props = $props();

	const GRID_COLS = 12;
	const ROW_HEIGHT = 150;

	function getEffectiveChartTypeDisplay(widget: any): string {
		const isBreakdownMetric = widget.metric_key && widget.metric_key.endsWith('_breakdown');

		if (isBreakdownMetric) {
			if (
				widget.chart_type === 'donut' ||
				widget.chart_type === 'pie' ||
				widget.chart_type === 'bar' ||
				widget.chart_type === 'area' ||
				widget.chart_type === 'small_multiples' ||
				widget.chart_type === 'table'
			) {
				return chartTypeName(widget.chart_type, widget.chart_type_display);
			}
			return chartTypeName('donut');
		}

		return chartTypeName(widget.chart_type, widget.chart_type_display);
	}

	// fork: `place` is where it stands on paper, where its band is a grid of its own.
	function getWidgetStyle(widget: any, place: { row: number; rows: number }): string {
		const x = widget.position_x || 0;
		const y = widget.position_y || 0;
		const w = widget.width || 6;
		const h = widget.height || 2;

		return `
			grid-column: ${x + 1} / span ${w};
			grid-row: ${y + 1} / span ${h};
			min-height: ${h * ROW_HEIGHT}px;
			--paper-row: ${place.row + 1} / span ${place.rows};
		`;
	}

	// Where a widget's number comes from: the metric for a custom widget,
	// the object for a built-in one.
	function widgetHref(widget: any): string | null {
		const instanceId = widget.metric_instance?.id ?? widget.metric_instance;
		if (instanceId && typeof instanceId === 'string') return `/metric-instances/${instanceId}`;
		const modelName = String(widget.target_content_type_display ?? '').toLowerCase();
		if (!modelName || !widget.target_object_id) return null;
		const urlModel = Object.entries(URL_MODEL_MAP).find(
			([, info]: [string, any]) => info?.name === modelName
		)?.[0];
		return urlModel ? `/${urlModel}/${widget.target_object_id}` : null;
	}
	function widgetLinkTitle(widget: any): string {
		return widget.metric_instance
			? m.openMetric()
			: m.openObject({ name: widget.target_object_name ?? '' });
	}

	// Where the metric's definition stands across the domains measuring it.
	function trackingHref(widget: any): string | null {
		const definitionId = widget.metric_instance?.metric_definition?.id;
		return definitionId ? `/metric-definitions/${definitionId}?tab=tracking` : null;
	}

	const maxRow = $derived(
		Math.max(2, ...widgets.map((w: any) => (w.position_y || 0) + (w.height || 2)))
	);
</script>

{#if widgets.length > 0}
	<div
		class="grid gap-4 compact:grid-cols-1! compact:grid-rows-none!"
		data-paper-grid
		use:paperCharts
		style="grid-template-columns: repeat({GRID_COLS}, 1fr); grid-template-rows: repeat({maxRow}, {ROW_HEIGHT}px);"
	>
		{#each paperBands(widgets) as band, index (index)}
			<div
				class="contents"
				data-paper-band
				data-paper-rows={band.rows}
				style="--paper-rows: {band.rows};"
			>
				{#each band.pairs as pair (band.widgets[pair[0]].id)}
					<div class="contents" data-paper-pair>
						{#each pair as i (band.widgets[i].id)}
							{@const widget = band.widgets[i]}
							<div
								class="card p-4 bg-white dark:bg-surface-900 shadow-sm flex flex-col compact:col-auto! compact:row-auto!"
								data-paper-span={widget.width || 6}
								data-paper-height={band.places[i].rows}
								style={getWidgetStyle(widget, band.places[i])}
							>
								{#if widget.display_title || widget.title}
									{@const href = widgetHref(widget)}
									{@const tracking = trackingHref(widget)}
									<div class="mb-3 relative">
										{#if tracking}
											<a
												href={tracking}
												class="absolute right-0 top-0 p-1 text-surface-500 hover:text-primary-600"
												title={m.trackAcrossDomains()}
												aria-label={m.trackAcrossDomains()}
												data-testid="widget-tracking-link"
											>
												<i class="fa-solid fa-table-cells text-xs" aria-hidden="true"></i>
											</a>
										{/if}
										<h4 class="font-semibold text-base {tracking ? 'pr-7' : ''}">
											{#if href}
												<a
													{href}
													class="hover:text-primary-600 hover:underline inline-flex items-center gap-2"
													title={widgetLinkTitle(widget)}
													data-testid="widget-source-link"
												>
													{widget.display_title || widget.title}
													<i
														class="fa-solid fa-arrow-up-right-from-square text-xs text-surface-400"
														aria-hidden="true"
													></i>
												</a>
											{:else}
												{widget.display_title || widget.title}
											{/if}
										</h4>
										{#if widget.chart_type !== 'text'}
											<p class="text-xs text-surface-500">
												{getEffectiveChartTypeDisplay(widget)} | {timeRangeName(
													widget.time_range,
													widget.time_range_display
												)}
											</p>
										{/if}
									</div>
								{/if}

								<div class="flex-1 min-h-0">
									{#key widget.samples?.length || widget.builtinSamples?.length}
										<DashboardWidgetChart
											{widget}
											samples={widget.samples || []}
											builtinSamples={widget.builtinSamples || []}
										/>
									{/key}
								</div>
							</div>
						{/each}
					</div>
				{/each}
			</div>
		{/each}
	</div>
{/if}
