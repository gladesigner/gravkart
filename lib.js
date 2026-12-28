// Rene funksjoner uten side eller kart, så de kan testes for seg.
(function (rot) {
  const rad = g => g * Math.PI / 180;

  function avstand(a, b) { // meter
    const dLat = rad(b[0] - a[0]), dLon = rad(b[1] - a[1]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
    return 12742000 * Math.asin(Math.sqrt(h));
  }

  function retning(a, b) { // grader fra nord
    const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0]));
    const x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }

  const himmel = g => ['nord', 'nordøst', 'øst', 'sørøst', 'sør', 'sørvest', 'vest', 'nordvest'][Math.round(g / 45) % 8];
  const meter = m => m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1).replace('.', ',') + ' km';

  // Oslo kommune: gravplassnummer.felt.rad.nummer. «22.053.06.010» → felt 53, rad 6, grav 10.
  // Andre former gjettes ikke; da står feltet tomt.
  function deler(nummer) {
    const m = /^\s*\d{1,3}\.(\d{1,3}[A-Za-z]?)\.(\d{1,3}[A-Za-z]?)\.(\d{1,4}[A-Za-z]?)\s*$/.exec(nummer || '');
    if (!m) return null;
    const [felt, rad, grav] = m.slice(1).map(s => s.replace(/^0+(?=\d)/, '').toUpperCase());
    return { felt, rad, grav };
  }
  // Ti sifre uten punktum, slik man taster på mobil: 2205306010 → 22.053.06.010
  function formater(nummer) {
    const s = (nummer || '').trim();
    const m = /^(\d{2})[\s,.]*(\d{3})[\s,.]*(\d{2})[\s,.]*(\d{3})$/.exec(s);
    return m ? m.slice(1).join('.') : s;
  }

  // Setter inn punktum mens man taster: 220530 → 22.053.0
  // Punktumet kommer først med neste siffer, så felt som 032B også kan skrives.
  function underveis(s) {
    if (!/^[\d.]+$/.test(s)) return s;
    const n = s.replace(/\./g, '').slice(0, 10);
    return [[0, 2], [2, 5], [5, 7], [7, 10]].map(([a, b]) => n.slice(a, b)).filter(Boolean).join('.');
  }

  // Gravplassnumre vi vet sikkert. Resten læres av graver brukeren har lagret.
  function gjenkjenn(nummer, graver) {
    if (!deler(nummer)) return '';
    const n = s => parseInt(s, 10), nr = n(nummer);
    const kjent = { 1: 'var-frelsers-gravlund', 22: 'nordre-gravlund' }[nr];
    if (kjent) return kjent;
    const like = new Set(graver.filter(g => deler(g.nummer) && n(g.nummer) === nr).map(g => g.gravlund));
    return like.size === 1 ? [...like][0] : '';
  }
  const felt = nummer => deler(nummer)?.felt || '';

  const norm = s => (s || '').toLowerCase().replace(/[,.]/g, ' ').replace(/\s+/g, ' ').trim();

  // Leser teksten brukeren har kopiert fra en gravside. Det som ikke finnes, står tomt.
  function lesTekst(tekst, gravlunder) {
    // Tekst fra et skjermbilde kan ha overskrift og verdi på samme linje
    const l = (tekst || '').split(/\r?\n/).flatMap(s => {
      const m = /^\s*(gravplass|gravnummer|festenummer|gravlagt med|festeutløp)\s*:?\s+(\S.*)$/i.exec(s);
      return m ? [m[1], m[2]] : [s];
    }).map(s => s.trim()).filter(Boolean);
    const ut = { navn: '', datoer: '', gravlund: '', nummer: '', med: '' };
    const overskrift = /^(gravplass|gravnummer|festenummer|gravlagt med|festeutløp|om graven|myndighet|om gravenmyndighet)$/i;
    const etter = navn => {
      const i = l.findIndex(s => s.toLowerCase() === navn);
      if (i < 0) return [];
      const r = [];
      for (let j = i + 1; j < l.length && !overskrift.test(l[j]); j++) r.push(l[j]);
      return r;
    };
    const d = l.findIndex(s => /^\d{2}\.\d{2}\.\d{4}\s*[-–]\s*\d{2}\.\d{2}\.\d{4}/.test(s));
    if (d > 0) { ut.navn = l[d - 1]; ut.datoer = l[d]; }
    const plass = norm(etter('gravplass').join(' '));
    const g = gravlunder.filter(x => plass.startsWith(norm(x.navn)));
    if (g.length === 1) ut.gravlund = g[0].id;
    ut.nummer = etter('gravnummer')[0] || (/\b\d{2}\.\d{3}[A-Za-z]?\.\d{2}\.\d{3}\b/.exec(tekst || '') || [''])[0] || (l.length === 1 && deler(formater(l[0])) ? formater(l[0]) : '');
    ut.med = etter('gravlagt med').join(', ');
    return ut;
  }

  // Beste kjente mål for en grav, og hvor nøyaktig det er.
  function maal(grav, graver, gravlunder, feltdata) {
    if (grav.pos) return { pos: grav.pos, type: 'grav' };
    const f = felt(grav.nummer), g = gravlunder.find(x => x.id === grav.gravlund);
    if (f) {
      const kjent = (feltdata[grav.gravlund] || {})[f];
      if (kjent) return { pos: kjent, type: 'felt' };
      const naboer = graver.filter(x => x.pos && x.gravlund === grav.gravlund && felt(x.nummer) === f);
      if (naboer.length) return { pos: [0, 1].map(i => naboer.reduce((s, x) => s + x.pos[i], 0) / naboer.length), type: 'nabo' };
    }
    return g ? { pos: g.midt, type: 'gravlund' } : null;
  }

  const gyldigPos = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;

  // Vasker en sikkerhetskopi: bare kjente felt og riktige typer slipper inn.
  function vask(liste, gravlunder) {
    if (!Array.isArray(liste)) throw new Error('Filen er ikke en gravliste');
    const s = v => typeof v === 'string' ? v.slice(0, 2000) : '';
    return liste.filter(g => g && s(g.navn) && s(g.id) && gravlunder.some(x => x.id === g.gravlund)).map(g => ({
      id: s(g.id), navn: s(g.navn), datoer: s(g.datoer), gravlund: g.gravlund, nummer: s(g.nummer), med: s(g.med), notat: s(g.notat),
      pos: gyldigPos(g.pos) ? g.pos : null, noyaktighet: Number.isFinite(g.noyaktighet) ? g.noyaktighet : null,
      endret: Number.isFinite(g.endret) && g.endret > 0 ? g.endret : 1
    }));
  }

  // Slår sammen det som ligger på enheten med det som ligger i skyen. Siste endring vinner.
  // «slettet» er { id: tidspunkt }, så en sletting på én enhet også når de andre.
  function flett(graver, slettet, sky, gravlunder) {
    const her = new Map(graver.map(g => [g.id, g])), vekk = { ...slettet }, opp = [], sett = new Set();
    for (const s of sky) {
      sett.add(s.id);
      const lokalt = her.get(s.id), tid = Math.max(lokalt?.endret || 0, vekk[s.id] || 0);
      if (s.endret > tid) {
        if (s.slettet) { her.delete(s.id); vekk[s.id] = s.endret; }
        else { const [ny] = vask([s], gravlunder); if (ny) { her.set(s.id, ny); delete vekk[s.id]; } }
      } else if (s.endret < tid) opp.push(s.id);
    }
    for (const id of [...her.keys(), ...Object.keys(vekk)]) if (!sett.has(id)) opp.push(id);
    const poster = [...new Set(opp)].map(id => her.has(id) ? { ...her.get(id), slettet: false } : { id, endret: vekk[id], slettet: true });
    return { graver: [...her.values()], slettet: vekk, opp: poster };
  }

  const api = { flett, avstand, retning, himmel, meter, deler, formater, underveis, gjenkjenn, felt, lesTekst, maal, vask };
  if (typeof module !== 'undefined') module.exports = api; else rot.Grav = api;
})(this);
