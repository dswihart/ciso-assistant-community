/**
 * Tells the style sheet when the text is much larger than usual and the window has no room for it
 * (./large-text.css).
 *
 * The size can come from the browser's font size, which `rem` follows, or from a phone that enlarges
 * only the letters, which `rem` does not follow. So a hidden word is measured, not a setting read.
 */

/** From this many times the usual size on, rows no longer fit beside each other. */
export const LARGE = 1.3;

/** With large text a window needs this much room at the usual size: 64rem, `lg` of Tailwind. The narrow
 *  layout starts later, at `md`. Between the two the mark makes rows wrap in the wide layout. */
const ROOM = 1024;

export function textScale(measured: number, usual: number): number {
	return measured > 0 && usual > 0 ? measured / usual : 1;
}

/**
 * No room: at this text size the window holds no more than a small one does at the usual size.
 * The measured size is off by a hundredth of a percent. Without rounding, a window of exactly 1536px
 * would be short of room at 150 % although the wide layout has started there.
 */
export function isCrowded(scale: number, windowWidth: number): boolean {
	return scale >= LARGE && windowWidth < Math.round(ROOM * scale);
}

const SAMPLE = '0000000000';

/**
 * Two marks on <html>. `data-text` is for the screen: large text in a window without room for it.
 * `data-paper-text` is for a print (./paperDashboard.css): large text in any window, because a sheet of
 * paper is narrower than 1024px.
 */
function setMarks(root: HTMLElement, scale: number) {
	if (isCrowded(scale, window.innerWidth)) root.dataset.text = 'large';
	else delete root.dataset.text;
	if (scale >= LARGE) root.dataset.paperText = 'large';
	else delete root.dataset.paperText;
}

/** Sent on the window after the size of the text or the mark on <html> has changed. */
export const TEXT_SIZE_CHANGED = 'textsizechanged';

/** Starts watching. Returns the function that stops it. */
export function watchTextSize(root: HTMLElement = document.documentElement): () => void {
	if (typeof ResizeObserver === 'undefined') return () => {};
	const probe = document.createElement('span');
	probe.setAttribute('aria-hidden', 'true');
	probe.textContent = SAMPLE;
	probe.style.cssText =
		'position:absolute;top:0;left:0;visibility:hidden;pointer-events:none;white-space:nowrap;' +
		'font:400 1rem/1 Arial,Helvetica,sans-serif;letter-spacing:0';
	document.body.append(probe);

	const pen = document.createElement('canvas').getContext('2d');
	if (pen) pen.font = '400 16px Arial, Helvetica, sans-serif';
	const usual = pen?.measureText(SAMPLE).width ?? 0;

	let before = '';
	const update = () => {
		const scale = textScale(probe.getBoundingClientRect().width, usual);
		setMarks(root, scale);
		const now = `${scale} ${root.dataset.text}`;
		if (now === before) return;
		before = now;
		window.dispatchEvent(new Event(TEXT_SIZE_CHANGED));
	};
	const observer = new ResizeObserver(update);
	observer.observe(probe);
	window.addEventListener('resize', update);
	update();
	return () => {
		observer.disconnect();
		window.removeEventListener('resize', update);
		probe.remove();
	};
}
