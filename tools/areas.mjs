// Extracts ground areas (woods, parks, pitches, pools…) from an OpenStreetMap API download into osm/areas.json.
//   node tools/areas.mjs map.json osm/areas.json
// Output: { kinds[], areas[] }; each area is [kindIdx, ring, ring…] and a ring is [x0, z0, x1, z1, …] in metres.
import { readFileSync, writeFileSync } from 'node:fs';
const [src, out] = process.argv.slice(2);
const LAT = 22.34115, LON = 114.18933, KX = 111320 * Math.cos(LAT * Math.PI / 180), KZ = 110574, EDGE = 520;
// First match wins, so a pitch inside a park tag set is a pitch. index.html paints kinds in its own order.
const KIND = t =>
  t.building || t['building:part'] || t.indoor || t.tunnel ? null :
  t.leisure === 'swimming_pool' || t.natural === 'water' || t.amenity === 'fountain' ? 'water' :
  t.leisure === 'pitch' || t.leisure === 'track' ? (/grass|turf/.test(t.surface || '') || /soccer|football/.test(t.sport || '') ? 'turf' : 'court') :
  t.leisure === 'playground' || t.leisure === 'fitness_station' ? 'play' :
  t.natural === 'wood' ? 'wood' : t.natural === 'scrub' ? 'scrub' :
  t.natural === 'grassland' || t.landuse === 'grass' || t.leisure === 'garden' || t.landuse === 'plant_nursery' ? 'grass' :
  t.leisure === 'park' || t.landuse === 'recreation_ground' ? 'park' :
  t.landuse === 'construction' || t.landuse === 'brownfield' || t.natural === 'rock' ? 'earth' :
  t.amenity === 'parking' || t.amenity === 'bus_station' ? 'asphalt' :
  t.landuse === 'residential' || t.amenity === 'school' || t.landuse === 'religious' || t.place === 'square' || t.leisure === 'sports_centre' ? 'estate' : null;

const els = JSON.parse(readFileSync(src, 'utf8')).elements;
const nodes = new Map(), ways = new Map();
for (const e of els) if (e.type === 'node') nodes.set(e.id, [(e.lon - LON) * KX, -(e.lat - LAT) * KZ]); else if (e.type === 'way') ways.set(e.id, e.nodes);
// Joins way pieces end to end; null when a piece is outside the download and the ring cannot close.
function rings(parts) {
  const left = parts.map(p => [...p]), done = [];
  while (left.length) {
    let r = left.pop();
    while (r[0] !== r.at(-1)) {
      const i = left.findIndex(p => p[0] === r.at(-1) || p.at(-1) === r.at(-1));
      if (i < 0) return null;
      const p = left.splice(i, 1)[0]; if (p[0] !== r.at(-1)) p.reverse();
      r = r.concat(p.slice(1));
    }
    done.push(r);
  }
  return done;
}
const kinds = [], areas = []; let skipped = 0;
for (const e of els) {
  const kind = e.tags && KIND(e.tags); if (!kind) continue;
  let rs;
  if (e.type === 'way') { if (e.nodes[0] !== e.nodes.at(-1)) continue; rs = [e.nodes]; }
  else if (e.type === 'relation' && e.tags.type === 'multipolygon') {
    const parts = e.members.filter(m => m.type === 'way').map(m => ways.get(m.ref));
    rs = parts.every(Boolean) ? rings(parts) : null;
    if (!rs) { skipped++; continue; }
  } else continue;
  const flat = rs.map(r => r.slice(0, -1).flatMap(id => nodes.get(id).map(v => Math.round(v * 10) / 10)));
  const xs = flat[0].filter((_, i) => i % 2 === 0), zs = flat[0].filter((_, i) => i % 2);
  if (Math.min(...xs) > EDGE || Math.max(...xs) < -EDGE || Math.min(...zs) > EDGE || Math.max(...zs) < -EDGE) continue;
  let k = kinds.indexOf(kind); if (k < 0) k = kinds.push(kind) - 1;
  areas.push([k, ...flat]);
}
writeFileSync(out, JSON.stringify({ kinds, areas }) + '\n');
console.log(areas.length + ' areas, ' + skipped + ' incomplete skipped:', kinds.map((k, i) => k + ' ' + areas.filter(a => a[0] === i).length).join(', '));
