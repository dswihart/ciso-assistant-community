import { afterNavigate, goto } from '$app/navigation';
import { page } from '$app/state';
import { fileOf } from './fileAddress.js';

/**
 * After the sign-in: opens the file that somebody asked for, once its page has come. Call it while the
 * outermost layout is being set up.
 */
export function openFileAfterSignIn() {
	let opened: string | undefined;
	afterNavigate(async ({ to }) => {
		const file = to && fileOf(to.url);
		if (!file || page.error) return;
		const isNew = file !== opened;
		opened = file;
		// Only once: not again when the page is loaded again, or on the way back to it. The page builds its
		// next address, such as that of a filter, from this one, so the app has to forget the file too.
		await goto(to.url.pathname + to.url.search, { replace: true, reset: false });
		if (isNew) location.assign(file);
	});
}
