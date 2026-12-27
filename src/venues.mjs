// Venues we track. `platform` picks the adapter in src/adapters; `config` is
// passed to it. How each ID was found is in README.md ("Adding a venue").
// `lat`/`lng` are postcode centroids (postcodes.io) unless noted.

const CSB = 'SH0vNlUuu9dpOHIFCYOQ'; // Community Sauna Baths' Periode merchant id
const PULSE_PREFIX = '^sauna & plunge\\s*\\|\\s*'; // every Pulse session name starts with it
const CSB_BOOK = 'https://www.community-sauna.co.uk/book';

export const VENUES = [
  {
    id: 'druid-street', venue: 'Druid Street Saunas', site: 'Bermondsey', platform: 'bookee',
    address: '132 Druid St, London SE1 2HH', lat: 51.49911, lng: -0.07368,
    url: 'https://www.druidstreetsaunas.co.uk/schedule',
    config: { urlPrefix: 'druidstreetsaunas', regionId: 2161, page: 'https://www.druidstreetsaunas.co.uk/schedule' },
  },
  {
    id: 'sauna-social-club-peckham', venue: 'Sauna Social Club', site: 'Peckham', platform: 'bookee',
    address: 'Brayards Rd, London SE15 2AG', lat: 51.46894, lng: -0.06097,
    url: 'https://www.saunasocialclub.co.uk/book',
    config: { urlPrefix: 'saunasocialclub', regionId: 1383, page: 'https://www.saunasocialclub.co.uk/book' },
  },

  {
    id: 'csb-hackney-wick', venue: 'Community Sauna Baths', site: 'Hackney Wick', platform: 'periode',
    address: 'Eastway Baths, 80 Eastway, London E9 5JH', lat: 51.54767, lng: -0.02831, url: CSB_BOOK,
    config: { merchantId: CSB, groupIds: ['Zt55HgzlhPsKz8toXAAz'] },
  },
  {
    id: 'csb-stratford', venue: 'Community Sauna Baths', site: 'Stratford', platform: 'periode',
    address: 'Penny Brookes St, London E20 1LB', lat: 51.54595, lng: -0.01148, url: CSB_BOOK,
    config: { merchantId: CSB, groupIds: ['frKBWNRIEfLLd4rgSSXn'] },
  },
  {
    id: 'csb-walthamstow', venue: 'Community Sauna Baths', site: 'Walthamstow', platform: 'periode',
    address: '47 Sutherland Rd, London E17 6BH', lat: 51.59182, lng: -0.03875, url: CSB_BOOK,
    config: { merchantId: CSB, groupIds: ['Z6Kqd0ODTjRGDunx1Sop'] },
  },
  {
    id: 'csb-camberwell', venue: 'Community Sauna Baths', site: 'Camberwell', platform: 'periode',
    address: 'Ruskin Park, Denmark Hill, London SE5 8EL', lat: 51.46508, lng: -0.09076, url: CSB_BOOK,
    config: { merchantId: CSB, groupIds: ['8onLepsdoq8ETUUUnSKi', 'OY2AC9JWhfIlwjFhEtJI'] },
  },
  {
    id: 'csb-peckham', venue: 'Community Sauna Baths', site: 'Peckham', platform: 'periode',
    address: 'Glengall Wharf Garden, 64 Glengall Rd, London SE15 6NF', lat: 51.4829, lng: -0.07173, url: CSB_BOOK,
    config: { merchantId: CSB, groupIds: ['dv1eJLfFfLrSMuROX1mV'] },
  },

  {
    id: 'arc-canary-wharf', venue: 'Arc', site: 'Canary Wharf', platform: 'marianatek',
    address: '1 Crossrail Place, London E14 5AR', lat: 51.50613, lng: -0.01782,
    url: 'https://www.arc-community.com/book-now',
    config: { tenant: 'arc', region: '48541', location: '48717', page: 'https://www.arc-community.com/book-now' },
  },
  {
    id: 'hotdrop-battersea', venue: 'Hotdrop', site: 'Battersea', platform: 'hotdrop',
    // Coordinates from the location record of its former booking system, Arketa.
    address: "66 Queen's Circus, London SW8 4LL", lat: 51.47754, lng: -0.14769,
    url: 'https://hotdropsauna.uk/book',
    config: {},
  },
  {
    id: 'sauna-and-plunge-shoreditch', venue: 'Sauna & Plunge', site: 'Shoreditch', platform: 'momence',
    address: '81 Great Eastern St, London EC2A 3HU', lat: 51.52524, lng: -0.08235,
    url: 'https://saunaandplunge.life/book-now/',
    config: { hostId: 99521, boardId: 79524, serviceId: 110021, durationMin: 30 },
  },

  {
    id: 'reset-islington', venue: 'Reset Sauna', site: 'Islington', platform: 'momence-schedule',
    address: '240 Upper Street, London N1 1RU', lat: 51.54527, lng: -0.10351,
    url: 'https://resetsauna.com/book-session',
    config: { hostId: 74215, locationIds: [277464] },
  },
  {
    id: 'waking-dreams-bethnal-green', venue: 'Waking Dreams', site: 'Bethnal Green', platform: 'momence-schedule',
    address: '1 Birkbeck Street, London E2 6JY', lat: 51.52575, lng: -0.0558,
    url: 'https://www.wakingdreams.co/schedule',
    config: { hostId: 31455, include: 'sauna' },
  },
  {
    id: 'urban-heat-camberwell', venue: 'Urban Heat', site: 'Camberwell', platform: 'momence-schedule',
    address: 'Camberwell Station Road, London SE5 9JN', lat: 51.47406, lng: -0.09724,
    url: 'https://www.urbanheatwellness.com/book',
    config: { hostId: 130322, include: 'sauna' },
  },
  {
    id: 'innervisions-south-bermondsey', venue: 'Innervisions Alchemy', site: 'South Bermondsey', platform: 'bookasession',
    address: 'Unit 1, Ilderton Wharf, Rollins Street, London SE15 1EP', lat: 51.48367, lng: -0.05035,
    url: 'https://bookasession.org/innervisions-alchemy',
    // The sauna, not the studio. Each start time is sold as 60, 90 or 120 minutes.
    config: { slug: 'innervisions-alchemy', locationIds: ['2fec66e1-fb09-4787-a9b2-c8d8da56fc72'], durationMin: 60, paged: true },
  },

  {
    id: 'saunos-islington', venue: 'Saunos', site: 'Regent\'s Canal, Islington', platform: 'legitfit',
    address: 'Packington Bridge, Shepherdess Walk, London N1 7JL', lat: 51.53362, lng: -0.09366,
    url: 'https://www.legitfit.com/p/timetable/saunoslimited',
    config: { profileId: 'saunoslimited' },
  },
  {
    id: 'cabin-clapham', venue: 'The Cabin Sauna', site: 'Clapham Common', platform: 'legitfit',
    address: 'Clapham Common, London SW4 0JA', lat: 51.46242, lng: -0.14009,
    url: 'https://thecabinsauna.co.uk/#booking',
    config: { profileId: '68b04a47252948e23c0661b4' },
  },
  {
    id: 'pulse-fulham', venue: 'Pulse Club', site: 'Fulham', platform: 'momence-schedule',
    address: '340 North End Rd, London SW6 1NB', lat: 51.48173, lng: -0.19987,
    url: 'https://www.pulseclubsauna.com/book?club=fulham',
    config: { hostId: 363096, locationIds: [327852], strip: PULSE_PREFIX },
  },
  {
    id: 'pulse-putney', venue: 'Pulse Club', site: 'Putney', platform: 'momence-schedule',
    address: '228 Upper Richmond Rd, London SW15 6TG', lat: 51.46143, lng: -0.21898,
    url: 'https://www.pulseclubsauna.com/book?club=putney',
    config: { hostId: 363096, locationIds: [327853], strip: PULSE_PREFIX },
  },
  {
    id: 'arvo-walthamstow', venue: 'Arvo', site: 'Walthamstow', platform: 'bookasession',
    address: '93 Shernhall Street, London E17 9HS', lat: 51.58385, lng: -0.00725,
    url: 'https://bookasession.org/arvo/l/sauna',
    config: { slug: 'arvo', locationIds: ['19842428-4db0-464f-8b22-43387fff0a33'] }, // the sauna, not the studio
  },
  {
    id: 'old-kent-road-sauna', venue: 'Old Kent Road Sauna', site: 'Peckham', platform: 'bookasession',
    address: '897a Old Kent Rd, London SE15 1NL', lat: 51.47874, lng: -0.05383,
    url: 'https://bookasession.org/okr',
    config: { slug: 'okr' },
  },
  {
    id: 'yogahome-stoke-newington', venue: 'Yogahome', site: 'Stoke Newington', platform: 'mindbody',
    address: '14 Allen Road, London N16 8SD', lat: 51.55510, lng: -0.08013,
    url: 'https://www.yogahome.com/sauna',
    config: { slug: 'yogahome', include: '^SAUNA' },
  },
  {
    id: 'and-soul-shoreditch', venue: 'The Sanctuary &Soul', site: 'Shoreditch', platform: 'momence-schedule',
    address: '114-116 Cheshire Street, London E2 6EJ', lat: 51.52372, lng: -0.06648,
    url: 'https://andsoulsanctuary.com/book-now',
    config: { hostId: 47026, include: '^(open|guided)\\b', strip: '^open\\s*[:|]\\s*' }, // also runs pilates and yoga
  },
  {
    id: 'sweheat-royal-docks', venue: 'Sweheat', site: 'Royal Docks', platform: 'acuity',
    address: '1 Dock Road, London E16 1AH', lat: 51.50598, lng: 0.0158,
    url: 'https://www.sweheatsauna.co.uk/book',
    // The 60- and 90-minute open sessions share one 12-person room; tracking the
    // 90-minute starts avoids listing every half hour twice.
    config: { host: 'sweheat.as.me', categories: ['Regular Sauna Sessions', 'Sauna Events'], exclude: '60 Minutes', serviceCapacity: 12 },
  },
  {
    id: 'revitalise-hackney', venue: 'Revitalise Urban Spa', site: 'Hackney', platform: 'bsport',
    address: 'Parkhaus, 2 Maple Path, London E5 8FD', lat: 51.5558, lng: -0.06631,
    url: 'https://www.revitaliseurbanspa.co.uk/bookings',
    config: { company: 5670 },
  },
  {
    // Coordinates for the Lowlu sites are from Lowlu's own club records.
    id: 'lowlu-wandsworth', venue: 'Lowlu', site: 'Wandsworth', platform: 'lowlu',
    address: 'The Padel Yard, 2 Armoury Way, London SW18 1HQ', lat: 51.45935, lng: -0.19122,
    url: 'https://lowlu.com/book',
    config: { clubId: 1 },
  },
  {
    id: 'lowlu-kentish-town', venue: 'Lowlu', site: 'Kentish Town', platform: 'lowlu',
    address: '44 Caversham Road, London NW5 2DS', lat: 51.54879, lng: -0.13742,
    url: 'https://lowlu.com/book',
    config: { clubId: 6 },
  },
  {
    id: 'lowlu-ilford', venue: 'Lowlu', site: 'Ilford', platform: 'lowlu',
    address: 'Rocket Padel, 2 The Drive, Ilford IG1 3PS', lat: 51.57167, lng: 0.05652,
    url: 'https://lowlu.com/book',
    config: { clubId: 8 },
  },
  {
    // Coordinates for the Temz sites are from Wunderbook's own tenant records.
    id: 'temz-teddington', venue: 'Temz Floating Saunas', site: 'Teddington', platform: 'wunderbook',
    address: 'The Lensbury, Broom Road, Teddington TW11 9NU', lat: 51.42687, lng: -0.33387,
    url: 'https://www.temzfloatingsaunas.com/book-now-/teddington/',
    config: { tenant: 'TEMZ_Floating_Saunas', location: 'Teddington, UK' },
  },
  {
    id: 'temz-hampton-court', venue: 'Temz Floating Saunas', site: 'Hampton Court', platform: 'wunderbook',
    address: 'The Mitre Hotel, Hampton Court Road, East Molesey KT8 9BN', lat: 51.40648, lng: -0.33609,
    url: 'https://www.temzfloatingsaunas.com/book-now-/hampton-court/',
    config: { tenant: 'TEMZ_Floating_Saunas_HC', location: 'Hampton Ct Rd, East Molesey, UK' },
  },
];
