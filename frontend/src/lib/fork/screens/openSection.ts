/**
 * A field that the browser refuses can lie in a closed section. The browser cannot show its message
 * there, so Save did nothing and said nothing. This opens the section, and when the field is the first
 * refused one of its form it gets the focus and the message of the browser.
 * @param content the content of the section
 * @param open opens the section
 * @returns the function that stops it
 */
export function openForRefused(content: HTMLElement, open: () => void): () => void {
	const isShown = (field: Element) => field.getClientRects().length > 0;
	const onInvalid = ({ target }: Event) => {
		const field = target as HTMLInputElement;
		if (isShown(field)) return;
		open();
		const first = ([...(field.form?.elements ?? [])] as HTMLInputElement[]).find(
			(one) => one.willValidate && !one.validity.valid
		);
		if (first !== field) return;
		// The section opens a moment later.
		let tries = 60;
		const report = () => {
			if (isShown(field)) field.reportValidity();
			else if (field.isConnected && tries--) requestAnimationFrame(report);
		};
		requestAnimationFrame(report);
	};
	// The event does not bubble.
	content.addEventListener('invalid', onInvalid, true);
	return () => content.removeEventListener('invalid', onInvalid, true);
}
