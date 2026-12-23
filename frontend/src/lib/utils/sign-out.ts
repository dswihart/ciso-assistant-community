import { forgetDrafts } from '#lib/fork/work/drafts.js';

// How pages look may stay in the browser after a sign-out. All else belongs to the person who
// leaves: filters, the chosen domain, boards, unsaved text, the chat. A key that is new upstream
// goes too.
const KEPT = [
	'ciso-theme',
	'domainsView',
	'domainIncludeSubdomains',
	'frameworkReportFiltersOpen',
	'tableColumnStates'
];

function forgetPerson() {
	forgetDrafts();
	for (const key of Object.keys(localStorage)) {
		if (!KEPT.includes(key)) localStorage.removeItem(key);
	}
	sessionStorage.clear();
	document.cookie = 'focus_folder_id=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
}

/**
 * One place for every sign-out button: each of them sends a form to /logout. The browser can still
 * ask about unsaved text then, and the person can stay. So nothing is forgotten before the page
 * really goes away.
 */
export function forgetOnSignOut() {
	// The session can also run out by itself. This runs before the app reads the stored filters.
	if (location.pathname === '/login') forgetPerson();
	let signingOut = false;
	let asked = false;
	document.addEventListener('submit', (event) => {
		signingOut = (event.target as HTMLFormElement).getAttribute('action') === '/logout';
		asked = false;
	});
	window.addEventListener('beforeunload', () => {
		// The first question belongs to the sign-out. One more means: the person stayed, and now
		// leaves for another reason.
		if (asked) signingOut = false;
		asked = true;
	});
	window.addEventListener('pagehide', () => {
		if (signingOut) forgetPerson();
	});
}

/**
 * For the sign-in page: whoever sees it is signed out. A page of the app that led here without a
 * new page load still holds the filters in its memory, so the sign-in page is loaded anew then.
 */
export function forgetOnSignIn(from: string | null, reload = () => location.reload()) {
	forgetPerson();
	if (from?.startsWith('/(app)')) reload();
}
