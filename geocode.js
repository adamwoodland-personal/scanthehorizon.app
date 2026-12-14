// COPY of lookupanddown.com/places.js (2026-10-30), renamed geocode.js for Scan the Horizon so it can't be
// confused with the places tiles. Keep the two in step: since 2026-12-14 everything below this header
// is the same, word for word, in both files.
//
// Place search for "Where are you looking from?", as on weathermodels.app: Photon (OpenStreetMap
// data, run by komoot) first, Open-Meteo's GeoNames geocoder if Photon fails or finds nothing.
// Only the words typed are sent; the page's no-referrer policy keeps the page address out of it.
// Results: [{ name, where, type, lat, lon, address, locality }].
//
// `address` marks a personal address (isAddress, below). The page then shares it only as `locality`,
// its suburb or town, since an address is as telling as a GPS fix (Scan the Horizon also remembers
// it only as that, rounded as a link is).
const TIMEOUT = 8000;

async function getJson(url, what) {
	const ac = new AbortController(), t = setTimeout(() => ac.abort(), TIMEOUT);
	try {
		const r = await fetch(url, { signal: ac.signal });
		if (!r.ok) throw new Error(`${what} answered ${r.status}`);
		return await r.json();
	} catch (e) {
		throw new Error(e.name === 'AbortError' ? `${what} took too long` : e.message || String(e));
	} finally { clearTimeout(t); }
}

// A personal address (2026-12-14: one rule for both sites, after a review found each missed a case the
// other caught): a street or road (Photon's type 'street'), whose name narrows a rounded spot down to
// a few doors; a home: an address point, a house, a block of flats or any building OpenStreetMap knows
// only as a building, a named cottage, farm or farmyard, a housing estate (or one house's grounds,
// mapped as one); or a house number on anything that isn't a public place. A public place keeps its
// name, house number or not: the Eiffel Tower is 5 Avenue Anatole France. (Photon gives shops,
// stations and landmarks the type 'house' too, so the type alone can't tell a home.)
const PUBLIC = new Set(['amenity', 'shop', 'tourism', 'leisure', 'historic', 'office', 'craft', 'healthcare',
	'emergency', 'club', 'sport', 'railway', 'aeroway', 'aerialway', 'public_transport', 'man_made', 'natural',
	'waterway', 'boundary', 'mountain_pass', 'military', 'power']);
const HOMES = new Set(['place/house', 'place/houses', 'place/isolated_dwelling', 'place/farm', 'landuse/farmyard', 'historic/house',
	'landuse/residential']);
export function isAddress(p) {
	const key = p.osm_key || '';
	if (p.type === 'street' || key === 'building' || HOMES.has(`${key}/${p.osm_value || ''}`)) return true;
	if (!p.name) return !!(p.housenumber || p.street);
	return !!p.housenumber && !PUBLIC.has(key);
}
// An address's suburb or town: the first of these that isn't the address itself. (Photon's own
// `locality` is left out: it can be a named estate, or even a business.)
const localityOf = (p, name) => [p.district, p.city, p.county, p.state, p.country].find((x) => x && x !== name) || '';

export function photonPlace(f) {
	const p = f.properties || {};
	const name = p.name || [p.housenumber, p.street].filter(Boolean).join(' ') || p.city || p.state || p.country || '?';
	const where = [];
	for (const x of [p.district, p.locality, p.city, p.county, p.state, p.country]) if (x && x !== name && !where.includes(x)) where.push(x);
	let type = p.osm_value || '';
	if (type === 'yes' || type === 'administrative') type = p.type === 'house' ? 'address' : (p.osm_key || '');
	const address = isAddress(p);
	return { name, where: where.join(', '), type: type.replace(/_/g, ' '),
		lat: +f.geometry.coordinates[1].toFixed(4), lon: +f.geometry.coordinates[0].toFixed(4),
		address, locality: address ? localityOf(p, name) : '' };
}

async function photon(q) {
	const u = new URL('https://photon.komoot.io/api/');
	u.searchParams.set('q', q);
	u.searchParams.set('limit', '10');
	u.searchParams.set('lang', 'en');
	const j = await getJson(u, 'Photon');
	const seen = new Set(), out = [];
	for (const f of j.features || []) {
		if (!f.geometry || !f.geometry.coordinates) continue;
		const p = photonPlace(f), k = (p.name + '|' + p.where).toLowerCase();
		if (!seen.has(k)) { seen.add(k); out.push(p); }
	}
	return out.slice(0, 8);
}

async function openMeteo(q) {
	const u = new URL('https://geocoding-api.open-meteo.com/v1/search');
	u.searchParams.set('name', q);
	u.searchParams.set('count', '8');
	u.searchParams.set('language', 'en');
	u.searchParams.set('format', 'json');
	const j = await getJson(u, 'The place finder');
	return (j.results || []).map((r) => ({ name: r.name, where: [r.admin1, r.country].filter(Boolean).join(', '), type: '', lat: r.latitude, lon: r.longitude }));
}

export async function geocode(q) {
	try {
		const list = await photon(q);
		if (list.length) return list;
	} catch (e) { /* fall back */ }
	return openMeteo(q);
}
