/**
 * What a form says about a wrong value when its schema has no text of its own.
 * The checking library speaks English only, so English keeps its texts and every
 * other language gets the texts of the message files.
 */
import { z } from 'zod';
import { m } from '#paraglide/messages.js';
import { getLocale } from '#paraglide/runtime.js';

type Issue = Parameters<z.core.$ZodErrorMap>[0];

const FORMATS: Record<string, () => string> = {
	url: m.forkFieldAddress,
	email: m.forkFieldEmail,
	date: m.forkFieldDate,
	datetime: m.forkFieldDate,
	uuid: m.forkFieldOption
};

function limitText(issue: Issue & { code: 'too_small' | 'too_big' }): string {
	const small = issue.code === 'too_small';
	const limit = String(small ? issue.minimum : issue.maximum);
	switch (issue.origin) {
		case 'string':
			if (small && limit === '1') return m.forkFieldRequired();
			return small ? m.forkFieldShort({ limit }) : m.forkFieldLong({ limit });
		case 'array':
		case 'set':
			return small ? m.forkFieldFew({ limit }) : m.forkFieldMany({ limit });
		case 'number':
		case 'int':
		case 'bigint':
			if (issue.inclusive) return small ? m.forkFieldMin({ limit }) : m.forkFieldMax({ limit });
			return small ? m.forkFieldAbove({ limit }) : m.forkFieldBelow({ limit });
		default:
			return m.forkFieldWrong();
	}
}

export function fieldMessage(issue: Issue): string {
	switch (issue.code) {
		case 'invalid_type':
			if (issue.input === undefined || issue.input === null || issue.input === '')
				return m.forkFieldRequired();
			if (issue.expected === 'int') return m.forkFieldWhole();
			if (issue.expected === 'number') return m.forkFieldNumber();
			if (issue.expected === 'date') return m.forkFieldDate();
			return m.forkFieldWrong();
		case 'too_small':
		case 'too_big':
			return limitText(issue as Issue & { code: 'too_small' | 'too_big' });
		case 'invalid_format':
			return (FORMATS[String(issue.format)] ?? m.forkFieldWrong)();
		case 'invalid_value':
			return m.forkFieldOption();
		default:
			return m.forkFieldWrong();
	}
}

z.config({ customError: (issue) => (getLocale() === 'en' ? undefined : fieldMessage(issue)) });
