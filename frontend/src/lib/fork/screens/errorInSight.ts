import { get } from 'svelte/store';
import { isBelowXl } from '#lib/utils/viewport.js';
import { pinnedHeight } from './pinnedHeader';
import { focusOnly, lowestLine } from './saveBar';

/**
 * Goes to a message in a form: the keyboard focus to its field, the window to the message. It is one
 * movement, so the focus does not scroll by itself. A message without a field gets the focus itself.
 *
 * Below xl, Save stands at the end of the form, so the message always comes to the middle, also inside
 * a window that scrolls by itself. From xl on the page moves only when message or field is out of sight,
 * also when the bar with Save lies over it.
 */
export function goToError(message: HTMLElement, field: HTMLElement | null) {
	if (!field) message.tabIndex = -1;
	const target = field ?? message;
	if (document.activeElement !== target) focusOnly(target);
	if (!get(isBelowXl) && inSight(message) && inSight(target)) return;
	const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
	message.scrollIntoView?.({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
}

function inSight(element: HTMLElement): boolean {
	const { top, bottom } = element.getBoundingClientRect();
	return top >= pinnedHeight() && bottom <= lowestLine(element);
}
