/**
 * Flash mode: the box to jump to an item stands at the lower edge of a small window (jumpBox.css). With very
 * large text it is high, and the button that opened it could lie below it. Then the page scrolls until
 * the button stands above the box, so that it can close the box again. In a very low window the box gives
 * the button that room, and scrolls inside.
 */
const SPACE = 12;
/** Less than this is too little for a box. Then it keeps its height and lies over the button. */
const LEAST = 120;

export function clearOfButton(box: HTMLElement): void {
	const button = box.parentElement?.querySelector<HTMLElement>(':scope > button');
	if (!button || getComputedStyle(box).position !== 'fixed') return;
	let above = box.getBoundingClientRect();
	const own = button.getBoundingClientRect();
	const covered =
		own.bottom > above.top &&
		own.top < above.bottom &&
		own.right > above.left &&
		own.left < above.right;
	if (!covered) return;
	const room = own.height + 2 * SPACE;
	if (above.top < room) {
		const below = window.innerHeight - above.bottom;
		if (window.innerHeight - room - below < LEAST) return;
		// Written with the height of the window, so that it follows when the phone is turned.
		box.style.maxHeight = `calc(100dvh - ${Math.ceil(room + below)}px)`;
		above = box.getBoundingClientRect();
	}
	window.scrollBy({ top: own.bottom - above.top + SPACE, behavior: 'instant' });
}
