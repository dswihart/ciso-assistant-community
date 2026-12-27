import { getLocale } from '#paraglide/runtime.js';

type Options = { locale?: 'en' };
export type Message = (inputs?: Record<string, never>, options?: Options) => string;

/**
 * A text in the language of the person. A language that has none in its message file gets
 * nothing here: the English text that the message would give may say less than the one at hand.
 */
export function ownText(say: (options: Options) => string): string | undefined {
	const text = say({});
	return getLocale() === 'en' || text !== say({ locale: 'en' }) ? text : undefined;
}
