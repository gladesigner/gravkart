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
  // Bare Oslos nummer er forklart av kommunen. Andre steder vises nummeret slik det er.
  const iOslo = g => !g?.kommune || g.kommune === 'Oslo';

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
    const like = gravlunder.filter(x => plass.startsWith(norm(x.navn))), lengst = Math.max(0, ...like.map(x => x.navn.length));
    const g = like.filter(x => x.navn.length === lengst);
    if (g.length === 1) ut.gravlund = g[0].id;
    ut.nummer = etter('gravnummer')[0] || (/\b\d{2}\.\d{3}[A-Za-z]?\.\d{2}\.\d{3}\b/.exec(tekst || '') || [''])[0] || (l.length === 1 && deler(formater(l[0])) ? formater(l[0]) : '');
    ut.med = etter('gravlagt med').join(', ');
    return ut;
  }

  // Beste kjente mål for en grav, og hvor nøyaktig det er.
  function maal(grav, graver, gravlunder, feltdata) {
    if (grav.pos) return { pos: grav.pos, type: 'grav' };
    const g = gravlunder.find(x => x.id === grav.gravlund), f = iOslo(g) ? felt(grav.nummer) : '';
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

  /* ---------- Rute langs stier ---------- */
  // Pakker ut veier.json for én gravlund til et nett av kanter
  function nett(data) {
    const punkter = [], naboer = [], kanter = [];
    let a = 0, b = 0;
    for (let i = 0; i < data.p.length; i += 2) { a += data.p[i]; b += data.p[i + 1]; punkter.push([a / 1e6, b / 1e6]); naboer.push([]); }
    for (const v of data.v) for (let i = 1; i < v.length; i++) {
      const [f, t] = [v[i - 1], v[i]], d = avstand(punkter[f], punkter[t]);
      naboer[f].push([t, d]); naboer[t].push([f, d]); kanter.push([f, t]);
    }
    return { punkter, naboer, kanter };
  }

  // Nærmeste punkt på linja a–b
  function innpaa(p, a, b) {
    const k = Math.cos(rad(p[0])), bx = (b[1] - a[1]) * k, by = b[0] - a[0], l = bx * bx + by * by;
    const t = l ? Math.max(0, Math.min(1, ((p[1] - a[1]) * k * bx + (p[0] - a[0]) * by) / l)) : 0;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }

  const UTENFOR = 4;   // en meter utenfor sti teller som fire, så ruta holder seg på stiene
  const MAKS_TIL_STI = 120;
  // Steder å gå inn på nettet: den nærmeste stien, og de som ligger nesten like nær
  function innganger(n, p) {
    const alle = n.kanter.map(([f, t]) => { const q = innpaa(p, n.punkter[f], n.punkter[t]); return { f, t, q, d: avstand(p, q) }; });
    const best = alle.reduce((m, x) => Math.min(m, x.d), Infinity);
    return best > MAKS_TIL_STI ? [] : alle.filter(x => x.d <= best + 25);
  }

  // Korteste vei langs stiene. Gir { linje, inn, ut, meter } der linje[0..inn] og linje[ut..] er utenfor sti, eller null.
  function rute(n, fra, til) {
    const start = innganger(n, fra), slutt = innganger(n, til);
    if (!start.length || !slutt.length) return null;
    const N = n.punkter.length, dist = new Float64Array(N).fill(Infinity), forrige = new Int32Array(N).fill(-1), via = new Array(N);
    const haug = [];
    const inn = (d, i) => { let k = haug.push([d, i]) - 1; while (k) { const o = (k - 1) >> 1; if (haug[o][0] <= haug[k][0]) break; [haug[o], haug[k]] = [haug[k], haug[o]]; k = o; } };
    const ta = () => {
      const topp = haug[0], siste = haug.pop();
      if (haug.length) { haug[0] = siste; let k = 0; for (;;) { let m = 2 * k + 1; if (m >= haug.length) break; if (m + 1 < haug.length && haug[m + 1][0] < haug[m][0]) m++; if (haug[k][0] <= haug[m][0]) break; [haug[m], haug[k]] = [haug[k], haug[m]]; k = m; } }
      return topp;
    };
    for (const s of start) for (const i of [s.f, s.t]) {
      const d = s.d * UTENFOR + avstand(s.q, n.punkter[i]);
      if (d < dist[i]) { dist[i] = d; via[i] = s.q; inn(d, i); }
    }
    while (haug.length) {
      const [d, i] = ta();
      if (d > dist[i]) continue;
      for (const [j, l] of n.naboer[i]) if (d + l < dist[j]) { dist[j] = d + l; forrige[j] = i; via[j] = null; inn(d + l, j); }
    }
    let best = { d: Infinity };
    for (const e of slutt) {
      for (const i of [e.f, e.t]) { const d = dist[i] + avstand(n.punkter[i], e.q) + e.d * UTENFOR; if (d < best.d) best = { d, i, q: e.q }; }
      // Start og mål ved samme stykke sti
      for (const s of start) if (s.f === e.f && s.t === e.t) { const d = s.d * UTENFOR + avstand(s.q, e.q) + e.d * UTENFOR; if (d < best.d) best = { d, i: -1, q: e.q, s: s.q }; }
    }
    // Er graven like ved, er det enklest å gå rett bort
    const rett = avstand(fra, til);
    if (rett <= 40 && rett * UTENFOR < best.d) return { linje: [fra, til], inn: 1, ut: 1, meter: rett };
    if (best.d === Infinity) return null;
    const sti = [];
    if (best.i < 0) sti.push(best.s);
    else { let i = best.i; for (;;) { sti.push(n.punkter[i]); if (forrige[i] < 0) { sti.push(via[i]); break; } i = forrige[i]; } sti.reverse(); }
    const linje = [fra, ...sti, best.q, til];
    const meter = lengde(linje);
    // Helt nær målet: ikke send noen rundt en omvei
    if (rett <= 25 && rett * 1.4 < meter) return { linje: [fra, til], inn: 1, ut: 1, meter: rett };
    return { linje, inn: 1, ut: linje.length - 2, meter };
  }
  const lengde = l => l.slice(1).reduce((s, p, i) => s + avstand(l[i], p), 0);

  // Punktet et stykke fram på ruta, som pila skal peke mot
  function framover(linje, meter) {
    for (let i = 1; i < linje.length; i++) {
      const d = avstand(linje[i - 1], linje[i]);
      if (d >= meter && d > 0) { const t = meter / d; return [0, 1].map(k => linje[i - 1][k] + (linje[i][k] - linje[i - 1][k]) * t); }
      meter -= d;
    }
    return linje[linje.length - 1];
  }

  const api = { iOslo, nett, rute, framover, flett, avstand, retning, himmel, meter, deler, formater, underveis, gjenkjenn, felt, lesTekst, maal, vask };
  if (typeof module !== 'undefined') module.exports = api; else rot.Grav = api;
})(this);
