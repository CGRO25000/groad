import { describe, expect, it } from 'vitest';
import { parseGeoFile } from './geoFiles';
import { guessActivity, poiKindOf, toRoute, toTrack } from './geoImport';
import { child, parseXml, textOf, XmlError } from './xml';

const KM = 1 / 111.195;

describe('lecteur XML', () => {
  it('lit éléments, attributs, entités et CDATA, sans préfixe d’espace de noms', () => {
    const root = parseXml(`<?xml version="1.0"?><!-- c --><a:r x="1 &amp; 2" y='z'><n>Col &lt;Faucille&gt;</n><d><![CDATA[<b>vu</b>]]></d><e/></a:r>`);
    expect(root.name).toBe('r');
    expect(root.attrs).toEqual({ x: '1 & 2', y: 'z' });
    expect(textOf(child(root, 'n'))).toBe('Col <Faucille>');
    expect(textOf(child(root, 'd'))).toBe('<b>vu</b>');
    expect(child(root, 'e')).toBeDefined();
  });

  it('ne développe aucune entité personnalisée (DTD ignorée)', () => {
    const root = parseXml('<!DOCTYPE r [<!ENTITY boom "AAAA">]><r>&boom;</r>');
    expect(textOf(root)).toBe('&boom;');
  });

  it('refuse un fichier incomplet ou mal fermé', () => {
    expect(() => parseXml('<a><b></a>')).toThrow(XmlError);
    expect(() => parseXml('<a>')).toThrow(XmlError);
    expect(() => parseXml('')).toThrow(XmlError);
  });

  it('rejette vite une balise démesurée au lieu de s’y enliser', () => {
    const started = Date.now();
    expect(() => parseXml(`<a ${'x'.repeat(2_000_000)}></a>`)).toThrow(XmlError);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('lit un gros fichier en un temps raisonnable', () => {
    const points = Array.from({ length: 120_000 }, (_, i) => `<trkpt lat="${47 + i * 1e-5}" lon="7.1"><ele>600</ele></trkpt>`).join('');
    const started = Date.now();
    const parsed = parseGeoFile(`<gpx><trk><trkseg>${points}</trkseg></trk></gpx>`);
    expect(parsed.lines[0].coords).toHaveLength(120_000);
    expect(Date.now() - started).toBeLessThan(5000);
  });
});

const gpxTrack = (withTime: boolean) => `<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">
<wpt lat="47.2" lon="7.1"><name>Station Avia</name></wpt><wpt lat="10" lon="10"><name>Loin</name></wpt>
<trk><name>Col du Chasseral</name><type>cycling</type><trkseg>
${[0, 1, 2, 3, 4]
  .map((i) => `<trkpt lat="${47.2 + i * 0.001}" lon="7.1"><ele>${600 + i * 10}</ele>${withTime ? `<time>2026-06-01T08:0${i}:00Z</time>` : ''}</trkpt>`)
  .join('')}
</trkseg></trk></gpx>`;

describe('import GPX', () => {
  it('une trace avec horaires devient une trace, avec altitudes et heures', () => {
    const parsed = parseGeoFile(gpxTrack(true));
    expect(parsed.format).toBe('gpx');
    expect(parsed.lines).toHaveLength(0);
    expect(parsed.tracks).toHaveLength(1);
    const [track] = parsed.tracks;
    expect(track.name).toBe('Col du Chasseral');
    expect(track.points).toHaveLength(5);
    expect(track.points[0][2]).toBe(600);
    expect(track.points[4][3] - track.points[0][3]).toBe(4 * 60_000);
    expect(track.kind).toBe('cycling');
    expect(guessActivity(track.kind)).toBe('vtt');
  });

  it('une trace sans horaires devient un parcours (aucune heure inventée)', () => {
    const parsed = parseGeoFile(gpxTrack(false));
    expect(parsed.tracks).toHaveLength(0);
    expect(parsed.lines).toHaveLength(1);
    expect(parsed.lines[0].ele).toEqual([600, 610, 620, 630, 640]);
    expect(parsed.waypoints.map((w) => w.name)).toEqual(['Station Avia', 'Loin']);
  });

  it('plusieurs segments donnent une trace avec des coupures', () => {
    const seg = (start: number) =>
      `<trkseg>${[0, 1, 2].map((i) => `<trkpt lat="47.2" lon="${7.1 + (start + i) * 0.001}"><time>2026-06-01T08:${String(start + i).padStart(2, '0')}:00Z</time></trkpt>`).join('')}</trkseg>`;
    const parsed = parseGeoFile(`<gpx><trk><name>t</name>${seg(0)}${seg(5)}</trk></gpx>`);
    expect(parsed.tracks[0].points).toHaveLength(6);
    expect(parsed.tracks[0].breaks).toEqual([3]);
  });

  it('un itinéraire (rte) devient un parcours, et les coordonnées invalides sont écartées', () => {
    const parsed = parseGeoFile('<gpx><rte><name>R</name><rtept lat="47" lon="7"/><rtept lat="999" lon="7"/><rtept lat="47.1" lon="7.1"/></rte></gpx>');
    expect(parsed.lines[0].coords).toEqual([[7, 47], [7.1, 47.1]]);
  });

  it('refuse ce qui n’est pas un GPX/KML ou ne contient aucun tracé', () => {
    expect(() => parseGeoFile('<html></html>')).toThrow(/ni un GPX ni un KML/);
    expect(() => parseGeoFile('<gpx><wpt lat="1" lon="1"/></gpx>')).toThrow(/Aucun tracé/);
    expect(() => parseGeoFile('pas du xml')).toThrow();
  });
});

describe('import KML', () => {
  it('lit une LineString avec altitudes et les points nommés', () => {
    const parsed = parseGeoFile(`<kml xmlns="http://www.opengis.net/kml/2.2"><Document><Folder>
      <Placemark><name>Boucle</name><LineString><coordinates>7.1,47.2,600 7.11,47.2,610
        7.12,47.21,620</coordinates></LineString></Placemark>
      <Placemark><name>Fontaine</name><Point><coordinates>7.11,47.2,0</coordinates></Point></Placemark>
    </Folder></Document></kml>`);
    expect(parsed.format).toBe('kml');
    expect(parsed.lines[0]).toMatchObject({ name: 'Boucle', coords: [[7.1, 47.2], [7.11, 47.2], [7.12, 47.21]], ele: [600, 610, 620] });
    expect(parsed.waypoints[0]).toMatchObject({ name: 'Fontaine', lngLat: [7.11, 47.2] });
  });

  it('lit un gx:Track avec horaires comme une trace', () => {
    const parsed = parseGeoFile(`<kml xmlns:gx="http://www.google.com/kml/ext/2.2"><Placemark><name>T</name><gx:Track>
      <when>2026-06-01T08:00:00Z</when><when>2026-06-01T08:01:00Z</when><when>2026-06-01T08:02:00Z</when>
      <gx:coord>7.1 47.2 600</gx:coord><gx:coord>7.11 47.2 610</gx:coord><gx:coord>7.12 47.2 620</gx:coord></gx:Track></Placemark></kml>`);
    expect(parsed.tracks).toHaveLength(1);
    expect(parsed.tracks[0].points[2]).toEqual([7.12, 47.2, 620, Date.parse('2026-06-01T08:02:00Z')]);
  });
});

describe('conversion en parcours et traces', () => {
  let n = 0;
  const newId = () => `id-${++n}`;

  it('une trace garde ses horaires et se date de la sortie', () => {
    const [parsed] = parseGeoFile(gpxTrack(true)).tracks;
    const track = toTrack(parsed, 'vtt', newId, Date.parse('2027-01-01T00:00:00Z'));
    expect(track.activity).toBe('vtt');
    expect(track.createdAt).toBe(parsed.points[0][3]);
    expect(track.stats.distanceM).toBeGreaterThan(300);
  });

  it('un parcours garde le tracé importé, recalcule ses statistiques et reprend les points proches', () => {
    const parsed = parseGeoFile(gpxTrack(false));
    const route = toRoute(parsed.lines[0], parsed.waypoints, '4x4', newId, 5);
    expect(route.closed).toBe(false);
    expect(route.points).toHaveLength(2);
    expect(route.legs).toHaveLength(1);
    expect(route.legs![0].coords).toHaveLength(5);
    expect(route.stats.distanceM).toBeGreaterThan(300);
    expect(route.stats.ascentM).toBeGreaterThan(0);
    expect(route.profile?.ele.length).toBeGreaterThan(2);
    expect(route.pois?.map((p) => p.name)).toEqual(['Station Avia']);
  });

  it('une boucle est reconnue et découpée en trois tronçons', () => {
    const ring = Array.from({ length: 13 }, (_, i): [number, number] => [7 + Math.cos((i / 12) * 2 * Math.PI) * 1.2 * KM, 47 + Math.sin((i / 12) * 2 * Math.PI) * 1.2 * KM]);
    const route = toRoute({ name: 'Anneau', coords: ring, ele: ring.map(() => null) }, [], 'moto', newId, 5);
    expect(route.closed).toBe(true);
    expect(route.points).toHaveLength(3);
    expect(route.legs).toHaveLength(3);
    expect(route.profile).toBeNull();
  });

  it('simplifie un tracé très dense', () => {
    const dense = Array.from({ length: 20_000 }, (_, i): [number, number] => [7 + i * 0.00002, 47 + Math.sin(i / 300) * 0.002]);
    const route = toRoute({ name: 'Dense', coords: dense, ele: dense.map(() => null) }, [], '4x4', newId, 5);
    expect(route.legs![0].coords.length).toBeLessThanOrEqual(8000);
  });

  it('devine véhicule et catégorie de point', () => {
    expect(guessActivity('hiking')).toBe('rando');
    expect(guessActivity('Motorcycle')).toBe('moto');
    expect(guessActivity('unknown')).toBeUndefined();
    expect(poiKindOf('Station-service Avia')).toBe('fuel');
    expect(poiKindOf('Fontaine du village')).toBe('water');
    expect(poiKindOf('Truc')).toBe('other');
  });
});
