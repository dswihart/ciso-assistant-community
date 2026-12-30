import { browser } from '$app/env';
import { listBelow, namesBelow, numbersBelow, radarNames } from '#lib/fork/screens/chartNames.js';
import { labelScale, readableLabels } from '#lib/fork/screens/chartText.js';
import { flowNames, flowOption } from '#lib/fork/screens/flowRoom.js';
import { radarRoom } from '#lib/fork/screens/radarRoom.js';
import { BELOW_MD, onMatchChange } from './viewport.js';

export function isDarkTheme(): boolean {
	return browser && document.documentElement.classList.contains('dark');
}

interface ThemeAwareChartOptions {
	rendererOpts?: Record<string, any>;
	/** Called after every (re)init so the component can attach instance-level
	 *  listeners (e.g. chart.on('click', …)) that don't survive a dispose. */
	onChart?: (chart: any) => void;
	/** Set false when the caller installs its own resize handling (e.g. a debounced
	 *  one for an expensive layout) and does not want the built-in listener too. */
	manageResize?: boolean;
	/** Below md (768px) the option is tightened: legend moves to a scrollable bottom row and
	 *  overlapping labels are hidden. Below xl (1280px) the names in a radar and a treemap get
	 *  more lines, and a ring leaves its title free. Desktop options are never touched. Set false
	 *  to opt out. */
	compact?: boolean;
}

/** Below xl, so a tablet held sideways too: there only those names and the rings change. */
const TABLET_QUERY = 'screen and (width < 80rem)';

const matches = (query: string): boolean =>
	typeof window !== 'undefined' &&
	typeof window.matchMedia === 'function' &&
	window.matchMedia(query).matches;

export const isCompactViewport = (): boolean => matches(BELOW_MD);

/** Breaks a name at spaces into lines of about 12 characters. A longer word keeps its own line. */
const wrapName = (name: unknown): string =>
	String(name ?? '')
		.split(/\s+/)
		.reduce<string[]>((lines, word) => {
			const last = lines.at(-1);
			if (last !== undefined && last.length + 1 + word.length <= 12)
				lines[lines.length - 1] = `${last} ${word}`;
			else lines.push(word);
			return lines;
		}, [])
		.join('\n');

const hasTitle = (option: any): boolean => [option.title].flat().some((title: any) => title?.text);

/** Lower and smaller, so that the title stays free. Not for a ring in px: chartRoom.ts has given it
 *  its room between the title and the legend. */
const RING_BELOW_TITLE = { center: ['50%', '52%'], radius: ['35%', '60%'] };

/** Below xl: whole names in a radar and a treemap, and no ring over its title. Works on a copy. */
function namesOption(option: any, width: number): any {
	const out = { ...option };
	// The names around a radar run out of a narrow chart: smaller circle, names on several lines.
	// A chart as wide as a tablet held upright has room for them. Beside large text a chart gets
	// narrower than on a phone.
	const tweakRadar = (radar: any) => ({
		...radar,
		radius: width < 280 ? '40%' : '50%',
		axisName: { formatter: wrapName, ...(radar.axisName ?? {}), fontSize: 10 }
	});
	if (width < 640) {
		if (Array.isArray(out.radar)) out.radar = out.radar.map(tweakRadar);
		else if (out.radar) out.radar = tweakRadar(out.radar);
	}
	// Whole names on several lines in place of an ellipsis.
	const titled = hasTitle(out);
	const tweakSeries = (se: any) => {
		if (se?.type === 'treemap')
			return { ...se, label: { ...(se.label ?? {}), overflow: 'break', fontSize: 10 } };
		const placed = typeof [se?.radius].flat()[0] === 'number';
		return se?.type === 'pie' && titled && !placed ? { ...se, ...RING_BELOW_TITLE } : se;
	};
	if (Array.isArray(out.series)) out.series = out.series.map(tweakSeries);
	else if (out.series) out.series = tweakSeries(out.series);
	return out;
}

/** On a phone each name of a radar gets the width that is left beside the circle, in the size of the
 *  text now: the last step, after the labels have grown. Without room for that, numbers stand around the
 *  circle and the names below it. A chart with an own formatter keeps it. */
function radarOption(option: any, container: HTMLElement, height: number): any {
	const width = container.clientWidth;
	const fit = (radar: any) => {
		const names = (radar?.indicator ?? []).map((one: any) => one?.name);
		if (!names.length || radar.axisName?.formatter !== wrapName) return radar;
		const middle = parseFloat([radar.center].flat()[1]);
		const room = radarRoom({
			width,
			height,
			names,
			size: radar.axisName.fontSize,
			middle: Number.isNaN(middle) ? 0.5 : middle / 100
		});
		if (!room) numbersBelow(container, radarNames(option, radar));
		const texts = new Map(
			names.map((name: unknown, i: number) => [name, room?.lines[i] ?? String(i + 1)])
		);
		return {
			...radar,
			radius: room?.radius ?? '60%',
			axisNameGap: room?.gap ?? 10,
			axisName: {
				...radar.axisName,
				fontSize: room?.size ?? radar.axisName.fontSize,
				formatter: (name: unknown) => texts.get(name) ?? wrapName(name)
			}
		};
	};
	if (!option.radar || width >= 640 || !width || !height) return option;
	return {
		...option,
		radar: Array.isArray(option.radar) ? option.radar.map(fit) : fit(option.radar)
	};
}

/** Tweaks for a small screen, applied on a copy of the option; the caller's option is not mutated. */
function compactOption(option: any): any {
	const out = { ...option };
	const tweakLegend = (legend: any) =>
		legend && legend.show !== false
			? {
					itemWidth: 14,
					itemGap: 8,
					...legend,
					type: 'scroll',
					orient: 'horizontal',
					left: 'center',
					top: 'auto',
					bottom: 0,
					textStyle: { ...(legend.textStyle ?? {}), fontSize: 11 }
				}
			: legend;
	if (Array.isArray(out.legend)) out.legend = out.legend.map(tweakLegend);
	else if (out.legend) out.legend = tweakLegend(out.legend);
	if (out.legend && out.grid && !Array.isArray(out.grid)) {
		const b = out.grid.bottom;
		// A centred axis name sits below the tick labels: leave room for it above the legend row.
		const named = [out.xAxis]
			.flat()
			.some((axis: any) => axis?.name && ['middle', 'center'].includes(axis.nameLocation));
		const min = named ? 80 : 48;
		out.grid = { ...out.grid, bottom: typeof b === 'number' ? Math.max(b, min) : min };
	}
	const tweakAxis = (axis: any) =>
		axis && axis.type !== 'value'
			? { ...axis, axisLabel: { hideOverlap: true, ...(axis.axisLabel ?? {}) } }
			: axis;
	for (const key of ['xAxis', 'yAxis']) {
		if (Array.isArray(out[key])) out[key] = out[key].map(tweakAxis);
		else if (out[key]) out[key] = tweakAxis(out[key]);
	}
	const tweakSeries = (se: any) =>
		se?.type === 'pie'
			? { ...se, labelLayout: { hideOverlap: true, ...(se.labelLayout ?? {}) } }
			: se;
	if (Array.isArray(out.series)) out.series = out.series.map(tweakSeries);
	else if (out.series) out.series = tweakSeries(out.series);
	return out;
}

/**
 * Inits an ECharts instance that rebuilds itself whenever the `dark` class on
 * <html> flips. `buildOption` is re-invoked on each theme change, so inline
 * theme-conditional colors are recomputed instead of frozen at first paint.
 * Returns a dispose function.
 */
export function mountThemeAwareChart(
	echarts: any,
	container: HTMLElement,
	buildOption: () => any,
	{
		rendererOpts = { renderer: 'svg' },
		onChart,
		manageResize = true,
		compact = true
	}: ThemeAwareChartOptions = {}
): () => void {
	let dark = isDarkTheme();
	let chart: any;
	let firstPaint = true;
	let builtWidth = 0;

	const init = (heightBefore = 0) => {
		let built = buildOption();
		namesBelow(container, compact && isCompactViewport() ? built : undefined);
		// On paper a box can be as high as its chart. Then it is flat while the chart is made anew, and
		// the drawing would have no height: it gets the one it had.
		const flat = heightBefore > 0 && !container.clientHeight;
		const size = flat ? { height: heightBefore } : {};
		chart = echarts.init(container, dark ? 'dark' : null, { ...rendererOpts, ...size });
		builtWidth = container.clientWidth;
		if (compact && matches(TABLET_QUERY)) built = namesOption(built, builtWidth);
		if (compact && isCompactViewport()) {
			const readable = readableLabels(compactOption(built));
			built = flowOption(readable, builtWidth);
			// A flow with letters smaller than the text.
			if (built !== readable && labelScale() > 1 && [built.series].flat()[0]?.label?.fontSize < 16)
				listBelow(container, flowNames(readable));
			built = radarOption(built, container, container.clientHeight || heightBefore);
		}
		const option = { ...built, backgroundColor: 'transparent' };
		// A theme-flip re-init must snap straight to the final frame: animating it looks
		// janky live, and window.print() can capture the chart mid-animation (blank/partial
		// in PDF exports). Only the very first mount keeps its entry animation.
		if (!firstPaint) {
			option.animation = false;
			// Treemap series have an animation default of their own, which wins over the chart's.
			if (option.series)
				option.series = [option.series].flat().map((se) => ({ ...se, animation: false }));
		}
		chart.setOption(option, true);
		onChart?.(chart);
		firstPaint = false;
	};
	const rebuild = () => {
		const height = container.clientHeight;
		chart.dispose();
		init(height);
	};
	init();
	container.setAttribute('data-theme-managed', 'true');

	let settling: ReturnType<typeof setTimeout> | undefined;
	const resize = () => {
		chart?.resize();
		// Compact options may size labels from the container: rebuild when a phone is rotated, once
		// the width has settled. A rebuild drops the zoom and the choices made in the legend.
		clearTimeout(settling);
		settling = setTimeout(() => {
			const width = container.clientWidth;
			if (!compact || !isCompactViewport() || !width || Math.abs(width - builtWidth) <= 1) return;
			rebuild();
		}, 200);
	};
	if (manageResize) window.addEventListener('resize', resize);

	// Containers resize without the window doing so (detail tables, accordions, tabs).
	// rAF-batched so a resize cannot loop.
	let pending = 0;
	const sizeObserver =
		!manageResize || typeof ResizeObserver === 'undefined'
			? undefined
			: new ResizeObserver(() => {
					cancelAnimationFrame(pending);
					pending = requestAnimationFrame(resize);
				});
	sizeObserver?.observe(container);

	const observer = new MutationObserver(() => {
		const now = isDarkTheme();
		if (now === dark) return;
		dark = now;
		rebuild();
	});
	observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

	// Crossing md or xl (rotation, split view, larger text) rebuilds so compact tweaks apply/lift. So
	// does a print, whose layout is the wide one.
	const stops = compact
		? [BELOW_MD, TABLET_QUERY].map((query) => onMatchChange(query, rebuild))
		: [];

	return () => {
		observer.disconnect();
		for (const stop of stops) stop();
		sizeObserver?.disconnect();
		cancelAnimationFrame(pending);
		clearTimeout(settling);
		if (manageResize) window.removeEventListener('resize', resize);
		container.removeAttribute('data-theme-managed');
		namesBelow(container);
		chart.dispose();
	};
}
