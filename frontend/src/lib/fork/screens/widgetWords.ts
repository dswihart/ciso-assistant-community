/** Names of the chart types, time ranges and units of a dashboard. The server sends English only. */
import { m } from '#paraglide/messages.js';
import { safeTranslate } from '#lib/utils/i18n.js';
import { ownText, type Message } from './ownText';

const CHART_TYPES: Record<string, () => string> = {
	kpi_card: m.kpiCard,
	donut: m.donutChart,
	pie: m.pieChart,
	bar: m.barChart,
	line: m.lineChart,
	area: m.areaChart,
	gauge: m.gauge,
	sparkline: m.sparkline,
	small_multiples: m.smallMultiples,
	table: m.table,
	text: m.text
};

// `last7Days` of upstream means something else: "vs 7d ago".
const TIME_RANGES: Record<string, () => string> = {
	last_hour: m.forkRangeLastHour,
	last_24_hours: m.forkRangeLast24Hours,
	last_7_days: m.forkRangeLast7Days,
	last_30_days: m.forkRangeLast30Days,
	last_90_days: m.forkRangeLast90Days,
	last_year: m.forkRangeLastYear,
	all_time: m.forkRangeAllTime,
	custom: m.forkRangeCustom
};

const UNITS: Record<string, Message> = {
	count: m.forkUnitCount,
	users: m.forkUnitUsers,
	bytes: m.forkUnitBytes,
	percentage: m.forkUnitPercentage,
	days: m.forkUnitDays,
	hours: m.unitHours,
	'events per second': m.forkUnitEvents
};

type Code = string | number;
const word = (words: Record<string, () => string>, code: Code, other?: string): string =>
	Object.hasOwn(words, code) ? words[code]() : (other ?? String(code));

export const chartTypeName = (code: Code, other?: string): string => word(CHART_TYPES, code, other);
export const timeRangeName = (code: Code, other?: string): string => word(TIME_RANGES, code, other);
/**
 * The same word for a unit on a card, on an axis and in a form. A language without these words
 * takes the ones of upstream. A unit that somebody added themselves keeps its name.
 */
export function unitWord(unit: Code): string {
	if (!Object.hasOwn(UNITS, unit)) return String(unit);
	const own = ownText((options) => UNITS[unit]({}, options));
	return (own ?? safeTranslate(String(unit))).toLowerCase();
}
