/** Words of the experiments with files: sizes, and what the server names with a code of its own. */
import { safeTranslate } from '#lib/utils/i18n.js';
import { toCamelCase } from '#lib/utils/locales.js';
import { m } from '#paraglide/messages.js';
import { getLocale } from '#paraglide/runtime.js';

const STATES: Record<string, () => string> = {
	pending: m.forkPilotPending,
	parsing: m.forkPilotParsing,
	parsed: m.forkPilotParsed,
	failed: m.forkPilotFailed,
	queued: m.forkPilotQueued,
	running: m.forkPilotRunning,
	succeeded: m.forkPilotSucceeded,
	cancelled: m.forkPilotCancelled
};
const ANSWERS: Record<string, () => string> = {
	yes: m.forkPilotAnswerYes,
	partial: m.forkPilotAnswerPartial,
	no: m.forkPilotAnswerNo,
	needs_info: m.forkPilotAnswerNeedsInfo
};
const MODES: Record<string, () => string> = {
	fast: m.forkPilotModeFast,
	thorough: m.forkPilotModeThorough
};

/** A code that is not known here stays as it is. */
const wordOf = (words: Record<string, () => string>) => (code: string) =>
	Object.hasOwn(words, code) ? words[code]() : code;

export const runState = wordOf(STATES);
export const answerWord = wordOf(ANSWERS);
export const modeWord = wordOf(MODES);

/** The kind of a source, such as `applied_control`. English shows the code, as before. */
export function kindWord(kind: string, english = kind.replace(/_/g, ' ')): string {
	if (getLocale() === 'en') return english;
	const word = safeTranslate(toCamelCase(kind));
	return word === toCamelCase(kind) ? english : word;
}

const number = (value: number, digits: number) =>
	value.toLocaleString(getLocale(), {
		minimumFractionDigits: digits,
		maximumFractionDigits: digits,
		useGrouping: false
	});

/** A confidence between 0 and 1. */
export const share = (value: unknown): string =>
	typeof value === 'number' ? number(value, 2) : '—';

export function sizeText(bytes: number): string {
	if (bytes < 1024) return m.forkLabBytes({ size: bytes });
	if (bytes < 1024 * 1024) return m.forkLabKilobytes({ size: number(bytes / 1024, 1) });
	return m.forkLabMegabytes({ size: number(bytes / 1024 / 1024, 1) });
}

export function durationText(ms: number | null): string {
	if (ms === null || ms < 0 || !Number.isFinite(ms)) return '—';
	const all = Math.floor(ms / 1000);
	const [hours, minutes, seconds] = [
		Math.floor(all / 3600),
		Math.floor((all % 3600) / 60),
		all % 60
	];
	if (hours) return m.forkPilotHours({ hours, minutes, seconds });
	return minutes ? m.forkPilotMinutes({ minutes, seconds }) : m.forkPilotSeconds({ seconds });
}
