/** The names of the invented organisation in the compliance tree, in the language of the person. */
import { m } from '#paraglide/messages.js';
import type { DomainTreeFeed } from '../../../routes/(app)/(internal)/experimental/domain-tree/feed';
import { ownText } from './ownText';

type Options = Parameters<Parameters<typeof ownText>[0]>[0];
type Name = (inputs?: Record<string, never>, options?: Options) => string;
type Kind = (inputs: { place: string }, options?: Options) => string;

const SECTIONS: Name[] = [
	m.forkSampleSection1,
	m.forkSampleSection2,
	m.forkSampleSection3,
	m.forkSampleSection4,
	m.forkSampleSection5,
	m.forkSampleSection6,
	m.forkSampleSection7,
	m.forkSampleSection8,
	m.forkSampleSection9,
	m.forkSampleSection10,
	m.forkSampleSection11,
	m.forkSampleSection12,
	m.forkSampleSection13,
	m.forkSampleSection14,
	m.forkSampleSection15,
	m.forkSampleSection16,
	m.forkSampleSection17,
	m.forkSampleSection18
];
const NAMES: Record<string, Name> = {
	Group: m.forkSampleGroup,
	'IT department': m.forkSampleItDepartment,
	Infrastructure: m.forkSampleInfrastructure,
	Workplace: m.forkSampleWorkplace,
	'Security operations': m.forkSampleSecurityOperations,
	'Business units': m.forkSampleBusinessUnits,
	Retail: m.forkSampleRetail,
	Manufacturing: m.forkSampleManufacturing,
	Iberia: m.forkSampleIberia,
	Ghent: m.forkSampleGhent,
	Krakow: m.forkSampleKrakow,
	Montreal: m.forkSampleMontreal,
	Singapore: m.forkSampleSingapore
};
/** Domains such as "Plant Lyon". */
const KINDS: Record<string, Kind> = {
	Subsidiary: m.forkSampleSubsidiary,
	Region: m.forkSampleRegion,
	Division: m.forkSampleDivision,
	IT: m.forkSampleIt,
	Finance: m.forkSampleFinance,
	HR: m.forkSampleHr,
	Operations: m.forkSampleOperations,
	Sales: m.forkSampleSales,
	'R&D': m.forkSampleRd,
	Legal: m.forkSampleLegal,
	Logistics: m.forkSampleLogistics,
	Site: m.forkSampleSite,
	Plant: m.forkSamplePlant,
	Office: m.forkSampleOffice,
	Team: m.forkSampleTeam
};

const own = (say: Name | undefined, text: string): string =>
	(say && ownText((options) => say({}, options))) ?? text;

function nameOf(text: string): string {
	if (Object.hasOwn(NAMES, text)) return own(NAMES[text], text);
	const [kind, ...rest] = text.split(' ');
	if (!rest.length || !Object.hasOwn(KINDS, kind)) return text;
	const place = nameOf(rest.join(' '));
	return ownText((options) => KINDS[kind]({ place }, options)) ?? `${kind} ${place}`;
}

/** The names only: the numbers and the shape of the tree stay the same. */
export function sampleInOwnWords(feed: DomainTreeFeed): DomainTreeFeed {
	const names = new Map(feed.folders.map(({ id, name }) => [id, nameOf(name)]));
	return {
		...feed,
		sections: feed.sections.map((one, i) => ({ ...one, name: own(SECTIONS[i], one.name) })),
		folders: feed.folders.map((one) => ({ ...one, name: names.get(one.id)! })),
		audits: feed.audits.map((one) => ({
			...one,
			name: `${one.name.split(' — ')[0]} — ${names.get(one.folder_id)}`
		}))
	};
}
