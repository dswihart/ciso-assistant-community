// How the page writes a value of a field when it shows what is stored and what was typed.

import { m } from '#paraglide/messages.js';
import { safeTranslate } from '#lib/utils/i18n.js';
import { getLocale } from '#paraglide/runtime.js';
import { same } from './fields';

type Values = Record<string, any>;

const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d/;
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const isEmpty = (value: unknown) =>
	value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length);

/** Undefined when the value is only an id. The page then has no words for it. */
export function inWords(field: string, value: unknown, page: Values = {}): string | undefined {
	if (isEmpty(value)) return m.forkSaveEmpty();
	if (typeof value === 'boolean') return value ? m.yes() : m.no();
	if (value instanceof File) return value.name;
	if (value instanceof Date) return value.toISOString().slice(0, 10);
	if (Array.isArray(value)) {
		const parts = value.map((part) => inWords(field, part, page));
		return parts.includes(undefined) ? undefined : parts.join(', ');
	}
	if (typeof value === 'object') {
		const lines = Object.entries(value as Values).map(
			([name, part]) => `${nameIn(name, page)}: ${inWords(name, part, page) ?? '?'}`
		);
		return lines.join('\n') || m.forkSaveEmpty();
	}
	const text = String(value);
	const choice = choicesOf(field, page).find((one) => String(one.value) === text);
	if (choice) return safeTranslate(String(choice.label));
	if (TIME.test(text) && !isNaN(Date.parse(text))) return timeOf(text);
	return ID.test(text) ? undefined : text;
}

export const timeOf = (when: string) =>
	new Date(when).toLocaleString(getLocale(), { dateStyle: 'long', timeStyle: 'short' });

/** Of two groups of values only what differs. Everything else is the same on both sides. */
export function onlyDifferent(one: unknown, other: unknown): [unknown, unknown] {
	if (!isGroup(one) || !isGroup(other)) return [one, other];
	const names = [...new Set([...Object.keys(one), ...Object.keys(other)])].filter(
		(name) => !same(one[name], other[name])
	);
	const part = (all: Values) => Object.fromEntries(names.map((name) => [name, all[name]]));
	return [part(one), part(other)];
}

const isGroup = (value: unknown): value is Values =>
	typeof value === 'object' &&
	value !== null &&
	[Object.prototype, null].includes(Object.getPrototypeOf(value));

/** The answers of a requirement stand below the address of their question. */
const questionsOn = (page: Values): Values => page.requirement?.questions ?? {};

const nameIn = (name: string, page: Values): string =>
	questionsOn(page)[name]?.text ?? safeTranslate(name);

function choicesOf(field: string, page: Values): { label: unknown; value: unknown }[] {
	const answers = questionsOn(page)[field]?.choices;
	if (answers) return answers.map((one: Values) => ({ label: one.value, value: one.urn }));
	const level = /_(proba|impact)$/.exec(field)?.[1];
	const found =
		page.selectOptions?.[field] ??
		page.model?.selectOptions?.[field] ??
		page[
			level
				? { proba: 'probabilityChoices', impact: 'impactChoices' }[level]!
				: `${field.replace(/_(\w)/g, (_, letter) => letter.toUpperCase())}Choices`
		] ??
		[];
	if (Array.isArray(found)) return found;
	return Object.entries(found as Values).map(([value, one]) => ({
		value,
		label: one?.name ?? one
	}));
}
