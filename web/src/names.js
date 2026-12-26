// Short display names, shared by the API and the server-rendered pages.
const SHORT = {
  'Community Sauna Baths': 'Community Sauna',
  'Druid Street Saunas': 'Druid Street',
  'The Cabin Sauna': 'The Cabin',
  'Old Kent Road Sauna': 'Old Kent Road',
  'Temz Floating Saunas': 'Temz',
  'Revitalise Urban Spa': 'Revitalise',
  'Innervisions Alchemy': 'Innervisions',
  'The Sanctuary &Soul': 'Sanctuary &Soul',
};
const slugify = (s) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const fullName = (v) => `${v.venue} ${v.site}`;

// Adds `name` and `slug`. Places with several sites need the area in their
// name to be told apart ("Community Peckham").
export function withNames(venues) {
  const count = {};
  for (const v of venues) count[v.venue] = (count[v.venue] ?? 0) + 1;
  return venues.map((v) => {
    const short = SHORT[v.venue] ?? v.venue;
    return { ...v, name: count[v.venue] > 1 ? `${short.replace(/ Sauna$/, '')} ${v.site}` : short, slug: slugify(fullName(v)) };
  });
}
