import { HEADER } from './pinnedHeader.js';
import { TEXT_SIZE_CHANGED } from './textSize.js';

/** The style of the messages in the outermost layout reads it. */
const ROOM = '--header-end';

/** Where the header ends that is in the window now. Without a header, or when it has scrolled away: 0. */
const endOfHeader = (): number =>
	Math.max(
		0,
		...[...document.querySelectorAll(HEADER)].map((part) => part.getBoundingClientRect().bottom)
	);

/**
 * Where the messages end that stand at the top of the window, over the place of this element. Without one: 0.
 * Those at the bottom of a wide window do not count.
 */
export function endOfMessages(element: Element): number {
	const { left, right } = element.getBoundingClientRect();
	const over = [...document.querySelectorAll('[data-y-position="top"] [data-testid="toast"]')]
		.map((message) => message.getBoundingClientRect())
		.filter((message) => message.left < right && message.right > left);
	return Math.max(0, ...over.map(({ bottom }) => bottom));
}

/**
 * A message at the top of the window stays up to 20 seconds. From now on it comes below the header, so the
 * button for the menu is free. Returns the function that stops it.
 */
export function watchMessageRoom(): () => void {
	const { style } = document.documentElement;
	let planned = 0;
	let last = '';
	const measure = () => {
		const now = `${Math.round(endOfHeader())}px`;
		if (now !== last) style.setProperty(ROOM, (last = now));
	};
	const plan = () => {
		cancelAnimationFrame(planned);
		planned = requestAnimationFrame(measure);
	};
	// The header comes and goes with the pages, and its height changes with the title.
	const observer = new MutationObserver(plan);
	observer.observe(document.body, { childList: true, subtree: true, characterData: true });
	const events = ['scroll', 'resize', TEXT_SIZE_CHANGED];
	for (const name of events) window.addEventListener(name, plan, { passive: true });
	plan();
	return () => {
		observer.disconnect();
		cancelAnimationFrame(planned);
		for (const name of events) window.removeEventListener(name, plan);
		style.removeProperty(ROOM);
	};
}
