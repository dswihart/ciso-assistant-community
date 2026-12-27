/** The words of the error page. The pages and SvelteKit name an error in English only. */
import { m } from '#paraglide/messages.js';
import { getLocale } from '#paraglide/runtime.js';
import { ownText, type Message } from './ownText';

const TEXTS: Record<string, Message> = {
	'Not Found': m.forkErrorNotFound,
	'Not found': m.forkErrorMissing,
	'Internal Error': m.forkErrorInternal,
	'Permission denied': m.permissionDenied,
	Unauthorized: m.forkErrorSignIn,
	'One or both audits not found': m.forkErrorAuditsMissing,
	'Both target and source audit IDs are required': m.forkErrorSourceTarget,
	'Both base and compare audit IDs are required': m.forkErrorBaseCompare,
	'No mapping path found between these frameworks': m.noMappingPath,
	'Document management feature is disabled': m.forkErrorDocumentsOff,
	'Policy documents feature is disabled': m.forkErrorPoliciesOff
};

/** The other texts say only a few different things. Their details are of no use to a reader. */
const KINDS: [RegExp, Message][] = [
	[
		/^(Failed to load|Failed to fetch|Error loading|Error fetching|Could not (load|get)|This could not be loaded)/,
		m.forkErrorLoad
	],
	[/not found\.?$/i, m.forkErrorMissing],
	[/^(Missing|Invalid|Unknown|Unsupported|ids must|No risk_assessment)\b/i, m.forkErrorRequest]
];

export const errorTitle = (status: number): string => m.forkErrorTitle({ status });

/** English stays as it is. So does a text that is not known here, and a language without these texts. */
export function errorText(message: string | undefined): string | undefined {
	if (message === undefined || getLocale() === 'en') return message;
	const file = message.match(/^Error fetching the (.+) file$/);
	if (file) return ownText((options) => m.forkErrorFile({ name: file[1] }, options)) ?? message;
	const known = Object.hasOwn(TEXTS, message)
		? TEXTS[message]
		: KINDS.find(([pattern]) => pattern.test(message))?.[1];
	return (known && ownText((options) => known({}, options))) ?? message;
}
