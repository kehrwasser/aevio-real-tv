// Canonical keys correspond to the existing live channel names.
// Exact regional variants take priority; never assign another region's schedule.
const mappings = [
  ['Das Erste', ['DasErste.de', 'ARD.de'], ['Das Erste', 'Das Erste HD']],
  ['ZDF', ['ZDF.de'], ['ZDF', 'ZDF HD']],
  ['ARTE', ['Arte.de', 'Arte.tv', 'Arte.fr@German'], ['ARTE', 'ARTE HD', 'ARTE Deutsch']],
  ['3sat', ['3sat.de'], ['3sat', '3sat HD']],
  ['NDR Hamburg', ['NDRHamburg.de', 'NDRFernsehen.de@Hamburg', 'NDRFernsehenHamburg.de'], ['NDR Hamburg', 'NDR FS HH', 'NDR Fernsehen Hamburg']],
  ['WDR', ['WDRFernsehenKöln.de', 'WDR.de', 'WDRFernsehen.de', 'WDRFernsehen.de@Koln', 'WDRFernsehenKoln.de'], ['WDR', 'WDR HD', 'WDR Fernsehen', 'WDR Köln']],
  ['BR Süd', ['BRFernsehenSüd.de', 'BRFernsehen.de@Sud', 'BRFernsehenSud.de', 'BRFernsehenSued.de'], ['BR Süd', 'BR Fernsehen Süd', 'Bayerisches FS Süd']],
  ['MDR Sachsen', ['MDRSachsen.de', 'MDRFernsehen.de@Sachsen', 'MDRFernsehenSachsen.de'], ['MDR Sachsen', 'MDR Fernsehen Sachsen']],
  ['SWR Baden-Württemberg', ['SWRFernsehenBW.de', 'SWRFernsehen.de@BadenWurttemberg', 'SWRFernsehenBadenWurttemberg.de'], ['SWR Baden-Württemberg', 'SWR Fernsehen Baden-Württemberg', 'SWR Fernsehen BW']],
  ['hr', ['hr.de', 'HRFernsehen.de'], ['hr', 'hr-fernsehen', 'hr Fernsehen']],
  ['rbb Berlin', ['RBBFernsehen.de@Berlin', 'RBBBerlin.de', 'RBBFernsehenBerlin.de'], ['rbb Berlin', 'rbb Fernsehen Berlin']],
  ['SR', ['SRFernsehen.de', 'SR.de'], ['SR', 'SR Fernsehen']],
  ['Radio Bremen', ['RadioBremenTV.de', 'RadioBremenFernsehen.de'], ['Radio Bremen', 'Radio Bremen TV', 'Radio Bremen Fernsehen']],
  ['KiKA', ['KiKA.de'], ['KiKA', 'KiKA HD']],
  ['phoenix', ['Phoenix.de'], ['phoenix', 'phoenix HD']],
  ['Neo', ['ZDFneo.de', 'Neo.de'], ['ZDFneo', 'ZDFneo HD', 'neo von ARD und ZDF', 'Neo']],
  ['Info', ['ZDFinfo.de', 'Info.de'], ['ZDFinfo', 'ZDFinfo HD', 'info von ARD und ZDF', 'Info']],
  ['Deutsche Welle', ['DWDeutsch.de', 'DW.de@German'], ['DW Deutsch', 'Deutsche Welle Deutsch']],
  ['WELT', ['Welt.de'], ['WELT', 'WELT HD']],
  ['N24 Doku', ['N24Doku.de'], ['N24 Doku', 'N24 Doku HD']],
  ['SPORT1', ['Sport1.de'], ['SPORT1', 'SPORT1 HD', 'Sport 1']],
  ['DELUXE MUSIC', ['DeluxeMusic.de'], ['DELUXE MUSIC', 'DELUXE MUSIC HD']]
];
const normalize = value => String(value ?? '').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const idNormalize = value => String(value ?? '').trim().toLowerCase().replace(/@(hd|sd)$/i,'');
export const channelNames = mappings.map(([name])=>name);

export function matchChannels(entries) {
  const result = new Map();
  for (const [name, ids, names] of mappings) {
    // Match exact IDs first (and accept HD/SD variants), then unambiguous exact
    // display-name aliases. No substring matching or fuzzy cross-region guessing.
    let match;
    for (const id of ids) {
      match = entries.find(entry => String(entry.id).toLowerCase() === id.toLowerCase())
        ?? entries.find(entry => idNormalize(entry.id) === idNormalize(id));
      if (match) break;
    }
    if (!match) {
      const aliases = new Set(names.map(normalize));
      const matches = entries.filter(entry => entry.names.some(alias => aliases.has(normalize(alias))));
      if (matches.length === 1) match = matches[0];
    }
    if (match && !result.has(match.id)) result.set(match.id, name);
  }
  return result;
}
