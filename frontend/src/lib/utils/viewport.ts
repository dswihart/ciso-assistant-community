import { readable } from 'svelte/store';

/** True below the Tailwind `lg` breakpoint (1024px). SSR-safe: false on the server. */
export const isBelowLg = readable(false, (set) => {
	if (typeof window === 'undefined' || !window.matchMedia) return;
	const mql = window.matchMedia('screen and (max-width: 1023.98px)');
	set(mql.matches);
	const handler = (e: MediaQueryListEvent) => set(e.matches);
	mql.addEventListener('change', handler);
	return () => mql.removeEventListener('change', handler);
});
