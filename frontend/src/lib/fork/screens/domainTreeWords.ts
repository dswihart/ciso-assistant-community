/** The words of the compliance tree of the domains that come from outside of its page. */
import { safeTranslate } from '#lib/utils/i18n.js';
import { m } from '#paraglide/messages.js';
import { errorText } from './errorWords';

type Average = 'audits' | 'pooled' | 'children';

/** How the average of a branch is made: its name in the choice, and what it means. */
export function averageWords(key: Average): { label: string; caption: string } {
	return {
		audits: { label: m.forkTreeMeanAudits(), caption: m.forkTreeMeanAuditsText() },
		pooled: { label: m.forkTreeMeanAll(), caption: m.forkTreeMeanAllText() },
		children: { label: m.forkTreeMeanChildren(), caption: m.forkTreeMeanChildrenText() }
	}[key];
}

/** The status of an audit in the middle of a line. */
export const statusWord = (status: string | null): string =>
	status ? safeTranslate(status).toLowerCase() : m.forkTreeNoStatus();

/** The server names the fault in English. */
export function treeError(message: string): string {
	const status = message.match(/^The domain tree could not be loaded \((\d+)\)/)?.[1];
	return status ? m.forkTreeFailed({ status }) : (errorText(message) ?? message);
}
