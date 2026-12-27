/**
 * The label of a select field. A press on it leads to the field, and there the list opens. When the list
 * is open already, the same press is meant to close it, as a press anywhere else beside the list does.
 * Without this the list closed and was open again at once, over the buttons of a pop-up.
 *
 * A field without any entry says that it is open too, but no list can be seen. Then there is nothing to
 * close, and the press leads to the field as usual.
 */
export function labelPress(label: HTMLLabelElement) {
	const isOpen = () => {
		const field = label.control;
		if (field?.getAttribute('aria-expanded') !== 'true') return false;
		// A list without a line in it has no height.
		return !!document
			.getElementById(field.getAttribute('aria-controls') ?? '')
			?.querySelector('li');
	};
	// By the time of the click the list can be closed: the press takes the focus away from the field.
	let wasOpen = false;
	const onPointerdown = () => (wasOpen = isOpen());
	const onClick = (event: MouseEvent) => {
		if (wasOpen || isOpen()) event.preventDefault();
		wasOpen = false;
	};
	label.addEventListener('pointerdown', onPointerdown);
	label.addEventListener('click', onClick);
	return {
		destroy() {
			label.removeEventListener('pointerdown', onPointerdown);
			label.removeEventListener('click', onClick);
		}
	};
}
