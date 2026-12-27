/** The words that the select field library says itself. */
import { m } from '#paraglide/messages.js';

export const selectWords = () => ({
	removeAllTitle: m.forkSelectRemoveAll(),
	removeBtnTitle: m.remove(),
	disabledInputTitle: m.forkSelectDisabled(),
	defaultDisabledTitle: m.forkSelectOptionDisabled(),
	duplicateOptionMsg: m.forkSelectDuplicate(),
	noMatchingOptionsMsg: m.forkSelectNoMatch(),
	createOptionMsg: m.forkSelectCreate()
});
