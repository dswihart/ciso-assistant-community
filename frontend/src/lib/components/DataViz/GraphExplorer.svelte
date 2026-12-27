<script lang="ts">
	import { escapeHtml } from '#lib/utils/helpers.js';
	import { onMount } from 'svelte';

	import { isCompactViewport, mountThemeAwareChart } from '#lib/utils/echartsTheme.js';
	import { NAME, showWholeGraph } from '#lib/fork/screens/graphRoom.js';
	import type * as echarts from 'echarts';
	import { getFlash } from 'sveltekit-flash-message';
	import { page } from '$app/state';
	import { m } from '#paraglide/messages.js';
	import { safeTranslate } from '#lib/utils/i18n.js';

	const flash = getFlash(page);

	interface Props {
		data: any;
		width?: string;
		height?: string;
		classesContainer?: string;
		title?: string;
		layout?: string;
		initLayout?: string;
		edgeLength?: number;
		name?: string;
		zoom?: number;
		color?: any;
		maxLegendItems?: number; // New prop to control legend items
		showNodeLabels?: boolean;
		legendPosition?: 'top' | 'bottom' | 'left' | 'right'; // New prop for legend position
		onNodeDoubleClick?: (params: any) => void;
	}

	let {
		data,
		width = '',
		height = 'h-full',
		classesContainer = '',
		title = '',
		layout = 'force',
		initLayout = 'circular',
		edgeLength = 50,
		name = 'graph',
		zoom = 1,
		color = [
			'#5470c6',
			'#91cc75',
			'#fac858',
			'#ee6666',
			'#73c0de',
			'#3ba272',
			'#fc8452',
			'#9a60b4',
			'#ea7ccc'
		],
		maxLegendItems = 20, // Default max legend items
		showNodeLabels = false,
		legendPosition = 'left', // Default legend position
		onNodeDoubleClick = () => {}
	}: Props = $props();

	let errorMessage = $state('');
	let searchQuery = $state('');
	let chart: echarts.ECharts;
	let format: typeof echarts.format;
	let currentEmphasisNodeIds: number[] = []; // Track multiple emphasized nodes
	const chart_id = `${name}_div`;
	let resizeTimeout: ReturnType<typeof setTimeout>;
	let categories = $state(
		data.categories.map((c) => {
			return { ...c, name: safeTranslate(c.name) };
		})
	);

	// Add custom formatter for tooltip to show custom edge label format
	// Rename to reflect that it now handles both edges and nodes
	const getCustomEdgeFormatter = () => {
		return (params) => {
			// Truncate function - truncates text to maxLength and adds ellipsis
			const truncate = (text) => {
				const maxLength = 25;
				if (text.length <= maxLength) return text;
				return text.substring(0, maxLength) + '...';
			};

			if (params.dataType === 'edge') {
				// Find source and target node names
				const sourceNode = data.nodes.find(
					(node) => node.id === params.data.source || node.name === params.data.source
				);

				const targetNode = data.nodes.find(
					(node) => node.id === params.data.target || node.name === params.data.target
				);

				// Get labels with fallback to 'unknown'
				let sourceLabel = sourceNode ? sourceNode.name : 'unknown';
				let targetLabel = targetNode ? targetNode.name : 'unknown';
				const value = escapeHtml(params.data.value || '');

				// Apply truncation
				sourceLabel = escapeHtml(truncate(sourceLabel));
				targetLabel = escapeHtml(truncate(targetLabel));

				// Return formatted label with src and tgt in bold, value in italic
				return `<b>${sourceLabel}</b> - <i>${value}</i> - <b>${targetLabel}</b>`;
			} else if (params.dataType === 'node') {
				// For nodes, truncate the name
				const nodeName = params.name || params.data.name || 'unnamed';
				// fork: beside the node the name can be shortened, so here it is whole.
				const truncatedName = escapeHtml(showNodeLabels ? nodeName : truncate(nodeName));

				// You can add additional node properties here if needed
				return `<b>${truncatedName}</b>`;
			}

			return escapeHtml(params.name);
		};
	};

	// Function to get legend configuration based on number of categories
	const getLegendConfig = () => {
		const hasMany = categories.length > maxLegendItems;

		// Base legend configuration
		const legendConfig = {
			data: categories.map((a) => a.name),
			type: hasMany ? 'scroll' : 'plain', // Use scroll type for many items
			orient: legendPosition === 'left' || legendPosition === 'right' ? 'vertical' : 'horizontal',
			...getLegendPositioning()
		};

		// Add scroll configuration if needed
		if (hasMany) {
			if (legendPosition === 'top' || legendPosition === 'bottom') {
				legendConfig.scrollDataIndex = 0;
				legendConfig.pageButtonItemGap = 5;
				legendConfig.pageButtonGap = 30;
				legendConfig.pageButtonPosition = 'end';
				legendConfig.pageFormatter = '{current}/{total}';
				legendConfig.pageIconColor = '#2f4554';
				legendConfig.pageIconInactiveColor = '#aaa';
				legendConfig.pageIconSize = 15;
				legendConfig.pageTextStyle = {
					color: '#666'
				};
			} else {
				// For vertical legends, limit height
				legendConfig.height = '60%';
			}
		}

		return legendConfig;
	};

	// Function to get legend positioning based on legendPosition prop
	const getLegendPositioning = () => {
		switch (legendPosition) {
			case 'top':
				return {
					top: 10,
					left: 'center'
				};
			case 'bottom':
				return {
					bottom: 10,
					left: 'center'
				};
			case 'left':
				return {
					left: 10,
					top: 'middle'
				};
			case 'right':
				return {
					right: 10,
					top: 'middle'
				};
			default:
				return {
					top: 10,
					left: 'center'
				};
		}
	};

	// Function to calculate dynamic spacing based on legend and title
	const calculateSpacing = () => {
		const categories = data.categories || [];
		const hasMany = categories.length > maxLegendItems;
		const hasTitle = title && title.trim().length > 0;

		// Calculate legend height/width based on position and items
		let legendSpace = 0;
		if (legendPosition === 'top' || legendPosition === 'bottom') {
			// For horizontal legends, calculate based on wrapping
			const itemsPerRow = Math.floor(12); // Approximate items per row
			const rows = Math.ceil(Math.min(categories.length, maxLegendItems) / itemsPerRow);
			legendSpace = hasMany ? 60 : Math.max(30, rows * 25);
		} else {
			// For vertical legends
			legendSpace = hasMany ? 200 : 150;
		}

		// Title space
		const titleSpace = hasTitle ? 60 : 20;

		return { legendSpace, titleSpace };
	};

	// fork: below lg the legend stands under the graph and there is no room for names.
	const FONT = '12px sans-serif';
	const chartWidth = () => document.getElementById(chart_id)?.clientWidth ?? 0;
	const shortName = (text: string) =>
		format.truncateText(text, Math.min(NAME, chartWidth() / 4), FONT, '…');
	/** Symbol, gap and longest name of the legend at the side. */
	const legendWidth = () =>
		30 +
		Math.max(0, ...categories.map((c: { name: string }) => format.getTextRect(c.name, FONT).width));
	/** A legend that would take a third of the drawing stands below it, in one row that scrolls. */
	const legendBelow = () =>
		isCompactViewport() ||
		(isStill && legendPosition === 'left' && legendWidth() > chartWidth() / 3);
	const nameWidth = (text: string) =>
		isCompactViewport() ? 0 : format.getTextRect(shortName(text), FONT).width;
	// Names that lie over each other are left out where the nodes stand at that moment. So with names
	// a graph is placed first. A large one still moves into place.
	const isStill = $derived(showNodeLabels && data.nodes.length <= 150);

	const getChartOptions = () => {
		const { legendSpace, titleSpace } = calculateSpacing();
		const compact = isCompactViewport();
		const below = legendBelow();
		const side = isStill ? Math.max(legendSpace, legendWidth()) : legendSpace;

		return {
			legend: below
				? {
						...getLegendConfig(),
						type: 'scroll',
						orient: 'horizontal',
						left: 'center',
						top: 'auto',
						height: 'auto',
						bottom: 0
					}
				: getLegendConfig(),
			tooltip: {
				formatter: getCustomEdgeFormatter(),
				label: {
					position: 'right',
					show: true
				},
				enterable: false,
				triggerOn: 'mousemove',
				backgroundColor: 'rgba(255, 255, 255, 0.95)',
				borderColor: '#ccc',
				borderWidth: 1,
				confine: true,
				extraCssText:
					'box-shadow: 0 0 3px rgba(0, 0, 0, 0.3); white-space: normal; box-sizing: border-box; max-width: min(24rem, 100% - 1rem);',
				textStyle: {
					color: '#333'
				}
			},
			title: {
				text: title,
				subtext: m.forkGraphForce(),
				top: legendPosition === 'top' ? legendSpace + 10 : 10,
				left: 'right'
			},
			color,
			series: [
				{
					type: 'graph',
					layout,
					symbolSize: 20,
					animation: false,
					zoom,
					animationDurationUpdate: 1500,
					animationEasingUpdate: 'quinticInOut',
					edgeSymbol: ['circle', 'arrow'],
					label: {
						position: 'right',
						formatter: (params: { name: string }) => shortName(params.name),
						show: showNodeLabels && !compact
					},
					draggable: true,
					roam: true,
					// Add explicit positioning for the graph
					top: legendPosition === 'top' ? legendSpace + titleSpace : titleSpace,
					bottom: below ? 50 : legendPosition === 'bottom' ? legendSpace + 20 : 20,
					left: legendPosition === 'left' && !below ? side + 20 : 20,
					right: legendPosition === 'right' && !below ? side + 20 : 20,
					data: data.nodes.map(function (node, idx) {
						node.id = idx;
						return node;
					}),
					emphasis: {
						focus: 'adjacency',
						label: {
							position: 'right',
							show: true
						}
					},
					selectedMode: 'series',
					select: {
						itemStyle: {
							borderColor: '#666',
							borderWidth: 2
						},
						label: {
							show: true
						}
					},
					categories,
					force: {
						edgeLength,
						repulsion: 200,
						gravity: 0.05,
						layoutAnimation: !isStill,
						friction: 0.1,
						initLayout
					},
					labelLayout: {
						hideOverlap: true
					},
					edgeLabel: {
						show: false // Hide permanent edge labels
					},
					edges: data.links,
					lineStyle: {
						curveness: 0.2,
						color: 'source',
						width: 1.5
					}
				}
			]
		};
	};

	/**
	 * Emphasizes (highlights) specific nodes in the chart by their IDs.
	 * Downplays previously emphasized nodes before applying new emphasis.
	 *
	 * @param nodeIds - A single node ID, an array of node IDs, or null to clear emphasis.
	 */
	const handleNodesEmphasis = (nodeIds: number[] | number | null) => {
		if (!chart) return;

		// Convert single ID to array for uniform handling
		const newNodeIds = Array.isArray(nodeIds) ? nodeIds : nodeIds !== null ? [nodeIds] : [];

		if (currentEmphasisNodeIds.length > 0) {
			chart.dispatchAction({
				type: 'downplay',
				dataIndex: currentEmphasisNodeIds
			});
		}

		if (newNodeIds.length > 0) {
			chart.dispatchAction({
				type: 'highlight',
				dataIndex: newNodeIds
			});
		}
		if (
			currentEmphasisNodeIds.length > 0 && // avoid infinite loop when both are empty, which shouldn't happen
			JSON.stringify(currentEmphasisNodeIds) === JSON.stringify(newNodeIds)
		) {
			// Same nodes, clear emphasis
			handleNodesEmphasis(null);
			currentEmphasisNodeIds = []; // this goes after to avoid
		} else if (newNodeIds.length !== 0) {
			// Not same nodes and not empty, set new emphasis
			currentEmphasisNodeIds = newNodeIds;
		}
	};

	/**
	 * Searches nodes by name and emphasizes those that match the query.
	 * Shows an alert if no nodes are found.
	 *
	 * @param query - The search string used to match node names.
	 */
	// Search function, maybe we can improve it later for fuzzy search?
	const searchNodes = (query: string) => {
		if (!query.trim()) return;

		const normalizedQuery = query.toLowerCase().trim();
		const nodes = data.nodes.filter((n) => n.name.toLowerCase().includes(normalizedQuery));

		const nodeIds = nodes.map((node) => node.id).filter((id) => id != null);

		if (nodeIds.length > 0) {
			handleNodesEmphasis(nodeIds);
			nodeIds.forEach((id) => {
				chart?.dispatchAction({
					type: 'focusNodeAdjacency',
					dataIndex: id
				});
			});
		} else {
			$flash = { type: 'error', message: m.noMatchingNodesFound() };
		}
	};

	onMount(() => {
		let dispose: (() => void) | undefined;
		let active = true;
		(async () => {
			const echarts = await import('echarts');
			if (!active) return;
			format = echarts.format;
			const element = document.getElementById(chart_id);

			if (!element) {
				console.error(`Element with id ${chart_id} not found`);
				return;
			}

			const disposeChart = mountThemeAwareChart(echarts, element, () => getChartOptions(), {
				rendererOpts: {}, // canvas: this layout is too heavy for svg
				manageResize: false, // the debounced handler below owns resizing
				onChart: (c: any) => {
					chart = c;
					c.on('click', (params: any) => {
						if (params.dataType === 'node') {
							handleNodesEmphasis(params.data.id);
						} else {
							handleNodesEmphasis(null);
						}
					});
					c.on('dblclick', onNodeDoubleClick);
					if (isStill) showWholeGraph(c, nameWidth);
				}
			});

			const handleResize = () => {
				clearTimeout(resizeTimeout);
				resizeTimeout = setTimeout(() => {
					chart?.resize();
					if (!chart || !isStill) return;
					if (!isCompactViewport()) chart.setOption(getChartOptions() as any);
					showWholeGraph(chart, nameWidth);
				}, 250);
			};

			window.addEventListener('resize', handleResize);

			dispose = () => {
				window.removeEventListener('resize', handleResize);
				clearTimeout(resizeTimeout);
				disposeChart();
			};
		})();
		return () => {
			active = false;
			dispose?.();
		};
	});

	const handleKeyDown = (event: KeyboardEvent) => {
		if (event.key === 'Enter') {
			searchNodes(searchQuery);
		}
	};
</script>

<div class="flex flex-col h-full bg-surface-50-950 shadow-sm">
	<div class="relative p-2">
		<label for="graph-search" class="sr-only">{m.search()}</label>
		<input
			id="graph-search"
			type="text"
			class="w-full rounded-md placeholder:text-surface-600-400 border-surface-200-800 bg-surface-50-950 text-surface-900-100 py-2.5 pe-10 shadow-xs"
			bind:value={searchQuery}
			onkeydown={handleKeyDown}
			placeholder={m.findANode()}
		/>
		<span class="absolute inset-y-0 end-0 grid w-10 place-content-center">
			<button
				type="button"
				class="text-surface-600-400 hover:text-surface-700-300"
				onclick={() => searchNodes(searchQuery)}
				aria-label={m.search()}
			>
				<svg
					xmlns="http://www.w3.org/2000/svg"
					fill="none"
					viewBox="0 0 24 24"
					stroke-width="1.5"
					stroke="currentColor"
					class="size-4"
				>
					<path
						stroke-linecap="round"
						stroke-linejoin="round"
						d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z"
					></path>
				</svg>
			</button>
		</span>
	</div>
	<div id={chart_id} class="{width} {height} {classesContainer} p-4" role="presentation"></div>
</div>
