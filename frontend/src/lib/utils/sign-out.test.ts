import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { onForget } from '#lib/fork/work/drafts.js';
import { forgetOnSignIn, forgetOnSignOut } from './sign-out';

const ID = '3f0c2c1e-0000-4000-8000-000000000001';

function submit(action: string) {
	document.body.innerHTML = `<form method="POST" action="${action}"><button>x</button></form>`;
	const form = document.querySelector('form')!;
	form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}
const asks = () => window.dispatchEvent(new Event('beforeunload'));
const goes = () => window.dispatchEvent(new Event('pagehide'));

function expectAllKept() {
	expect(localStorage.length).toBe(6);
	expect(sessionStorage.length).toBe(1);
	expect(document.cookie).toContain(ID);
}
function expectOnlyLooksKept() {
	expect(Object.keys(localStorage).sort()).toEqual(['ciso-theme', 'tableColumnStates']);
	expect(sessionStorage.length).toBe(0);
	expect(document.cookie).not.toContain('focus_folder_id');
}

beforeAll(forgetOnSignOut);
beforeEach(() => {
	localStorage.clear();
	sessionStorage.clear();
	localStorage.setItem('ciso-theme', 'dark');
	localStorage.setItem('tableColumnStates', '{"applied-controls":["name"]}');
	localStorage.setItem('tableFilterStates', `{"/applied-controls":{"folder":["${ID}"]}}`);
	localStorage.setItem('focusMode', `{"id":"${ID}","name":"Domain A"}`);
	localStorage.setItem(`assetBoard:positions:${ID}`, '{}');
	localStorage.setItem(`fork-draft:me:${ID}`, '{"text":"unsaved"}');
	sessionStorage.setItem('ciso:breadcrumbs', '[{"label":"Domain A"}]');
	document.cookie = `focus_folder_id=${ID}; path=/`;
});

describe('what the browser keeps after a sign-out', () => {
	it('keeps how pages look, and nothing that a person opened, chose or typed', () => {
		const stop = vi.fn();
		const end = onForget(stop);
		submit('/logout');
		asks();
		goes();
		expectOnlyLooksKept();
		expect(stop).toHaveBeenCalled();
		end();
	});

	it('works in a browser that does not ask before it leaves', () => {
		submit('/logout');
		goes();
		expectOnlyLooksKept();
	});

	it('forgets nothing while the person can still decide to stay', () => {
		const stop = vi.fn();
		const end = onForget(stop);
		submit('/logout');
		asks();
		expectAllKept();
		expect(stop).not.toHaveBeenCalled();
		end();
	});

	it('forgets nothing when the person stayed and closes or reloads the page later', () => {
		submit('/logout');
		asks();
		asks();
		goes();
		expectAllKept();
	});

	it('forgets all when the person stayed and signs out after all', () => {
		submit('/logout');
		asks();
		submit('/logout');
		asks();
		goes();
		expectOnlyLooksKept();
	});

	it('forgets nothing when another form is sent', () => {
		submit('/applied-controls?/create');
		goes();
		expectAllKept();
	});
});

describe('what the sign-in page leaves of a session that ran out', () => {
	it('is clean before the app reads the stored filters', () => {
		history.replaceState(null, '', '/login?next=/assets');
		forgetOnSignOut();
		expectOnlyLooksKept();
		history.replaceState(null, '', '/');
	});

	it('keeps only how pages look', () => {
		const reload = vi.fn();
		forgetOnSignIn(null, reload);
		expectOnlyLooksKept();
		expect(reload).not.toHaveBeenCalled();
	});

	it('starts anew after a page of the app, because that one still holds the filters', () => {
		const reload = vi.fn();
		forgetOnSignIn('/(app)/(internal)/[model=urlmodel]', reload);
		expectOnlyLooksKept();
		expect(reload).toHaveBeenCalledOnce();
	});

	it('does not start anew after another public page', () => {
		const reload = vi.fn();
		forgetOnSignIn('/(authentication)/password-reset', reload);
		expect(reload).not.toHaveBeenCalled();
	});
});
