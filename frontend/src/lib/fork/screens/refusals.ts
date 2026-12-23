// What the server refuses is told on the screen, with the reason.

/** The reasons are whole sentences, so they need more time than a short message. */
export const TIME_TO_READ = 20000;

/** The reasons in a refusal, as one text. Empty when the server gave none. */
export const whyRefused = (answer: any): string =>
	[answer?.non_field_errors ?? answer?.detail]
		.flat()
		.filter((text) => typeof text === 'string')
		.join(' ');
