/** Values of a record that are no text: the page of a preset shows several of them. */
import { safeTranslate } from '#lib/utils/i18n.js';
import { m } from '#paraglide/messages.js';

// The parts of a preset have codes that no message file names.
const PARTS: Record<string, () => string> = {
	company_size: m.forkPresetSize,
	sme: m.forkPresetSme,
	large: m.forkPresetLarge,
	industry: m.forkPresetIndustry,
	region: m.forkPresetRegion,
	goal: m.forkPresetGoal,
	enable: m.forkPresetEnable,
	disable: m.forkPresetDisable
};

const isSimple = (value: unknown) => value === null || typeof value !== 'object';

/** An object that has only simple values, or lists of them, and no name of its own. */
export function isFlat(value: unknown): value is Record<string, unknown> {
	if (isSimple(value) || Array.isArray(value)) return false;
	const { str, name, ...rest } = value as Record<string, unknown>;
	const parts = Object.values(rest);
	return !str && !name && parts.every((part) => [part].flat().every(isSimple));
}

/** A code gets its word. A sentence that somebody wrote stays as it is. */
function word(value: unknown): string {
	if (typeof value === 'boolean') return value ? m.yes() : m.no();
	if (typeof value === 'string' && /^[\w-]+$/.test(value))
		return Object.hasOwn(PARTS, value) ? PARTS[value]() : safeTranslate(value);
	return String(value ?? '') || '--';
}

const words = (value: unknown): string =>
	Array.isArray(value) ? value.map(word).join(', ') || '--' : word(value);

/** One line for each part, or "Audit: 2" for a kind and how many there are of it. */
export function plainText(value: unknown): string {
	if (isSimple(value)) return safeTranslate(value as string);
	const record = value as Record<string, unknown>;
	if (!Object.values(record).every((part) => [part].flat().every(isSimple))) return String(value);
	if (Object.keys(record).sort().join() === 'count,type')
		return `${word(record.type)}: ${record.count}`;
	return (
		Object.entries(record)
			.map(([name, part]) => `${word(name)}: ${words(part)}`)
			.join('\n') || '--'
	);
}
