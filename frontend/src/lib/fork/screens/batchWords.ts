/** What the server answers when many records are created at once. It answers in English only. */
import { safeTranslate } from '#lib/utils/i18n.js';
import { m } from '#paraglide/messages.js';
import { getLocale } from '#paraglide/runtime.js';
import { errorText } from './errorWords';
import { ownText, type Message } from './ownText';

const KNOWN: [RegExp, Message][] = [
	[/^Empty (asset|entity|feared event) name$/, m.forkBatchNoName],
	[/^Please enter at least one /, m.forkBatchNothing],
	[/^Please select a folder$/, m.forkBatchFolderPick],
	[/^Please select an EBIOS RM study$/, m.forkBatchStudyPick],
	[/^Folder not found$/, m.forkBatchNoFolder],
	[/^EBIOS RM Study not found$/, m.forkBatchNoStudy],
	[/^You do not have permission to add assets here$/, m.forkBatchNotAllowed],
	[/^(Failed to create |An error occurred|Batch asset creation failed)/, m.forkBatchFailed]
];

function sentence(text: string): string {
	if (getLocale() === 'en') return text === 'permissionDenied' ? m.permissionDenied() : text;
	const known = KNOWN.find(([pattern]) => pattern.test(text))?.[1];
	const own = known && ownText((options) => known({}, options));
	return own ?? errorText(safeTranslate(text)) ?? text;
}

/** A text, or the refused fields of a line with the reasons for each. */
export function batchError(error: unknown): string {
	if (typeof error === 'string') return sentence(error);
	if (Array.isArray(error)) return error.map(batchError).join(' ');
	if (!error || typeof error !== 'object') return m.forkErrorOccurred();
	return Object.entries(error)
		.map(([field, reasons]) =>
			field === 'non_field_errors'
				? batchError(reasons)
				: `${safeTranslate(field)}: ${batchError(reasons)}`
		)
		.join(' ');
}

/** The type of an asset. English keeps the word of the server. */
export const batchType = (type: string): string =>
	getLocale() === 'en' ? type : safeTranslate(type);
