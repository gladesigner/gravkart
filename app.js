'use strict';
const VERSJON = '1.7.0', VERSJONSDATO = '28.12.2026 kl. 15:15';
const $ = id => document.getElementById(id);
const NOKKEL = 'gravkart-graver';
let gravlunder = [], feltdata = {}, graver = [], valgtId = null, redigerer = null;
let slettet = {}, eier = null, sky = null, bruker = null; // synk
let min = null, vakt = null, kompass = null, flytter = false;

function el(tag, egenskaper, ...barn) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(egenskaper || {})) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else e.setAttribute(k, v);
  }
  e.append(...barn.filter(b => b !== null && b !== undefined && b !== ''));
  return e;
}

/* ---------- Rute langs stiene ---------- */
let veidata = null; const nettene = {}; // veidata er null til filen er lastet
let venter = null; // graven som får plass så snart GPS-en er nøyaktig nok
let sisteRute = { nokkel: null, rute: null };
function finnRute(g, m) {
  if (!min || !veidata?.[g.gravlund]) return null;
  const nokkel = [g.gravlund, ...min.pos, ...m.pos].join();
  if (sisteRute.nokkel !== nokkel) sisteRute = { nokkel, rute: Grav.rute(nettene[g.gravlund] ||= Grav.nett(veidata[g.gravlund]), min.pos, m.pos) };
  return sisteRute.rute;
}
function tegnRute(g, m) {
  const r = finnRute(g, m), strek = (l, o) => L.polyline(l, { color: '#a3341f', weight: 4, interactive: false, ...o }).addTo(lagGrav);
  if (!r) { strek([min.pos, m.pos], { weight: 3, dashArray: '6 8' }); return; }
  const sti = r.linje.slice(r.inn, r.ut + 1);
  if (sti.length > 1) { strek(sti, { color: '#fff', weight: 9, opacity: .9 }); strek(sti, { weight: 5 }); }
  for (const l of [r.linje.slice(0, r.inn + 1), r.linje.slice(r.ut)]) if (l.length > 1) strek(l, { dashArray: '4 8' });
}

/* ---------- Kart ---------- */
const kart = L.map('kart', { zoomControl: false }).setView([59.925, 10.77], 11);
L.control.zoom({ position: 'topright', zoomInTitle: 'Zoom inn', zoomOutTitle: 'Zoom ut' }).addTo(kart);
const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 21, maxNativeZoom: 19, attribution: '© OpenStreetMap' });
const topo = L.tileLayer('https://cache.kartverket.no/v1/wmts/1.0.0/topo/default/webmercator/{z}/{y}/{x}.png', { maxZoom: 21, maxNativeZoom: 18, attribution: '© Kartverket' });
osm.addTo(kart);
L.control.layers({ 'Stier og veier (OpenStreetMap)': osm, 'Norgeskart (Kartverket)': topo }, null, { position: 'topright' }).addTo(kart);
L.control.scale({ imperial: false }).addTo(kart);
const lagGravlund = L.layerGroup().addTo(kart), lagGrav = L.layerGroup().addTo(kart), lagMeg = L.layerGroup().addTo(kart);
const lagFelt = L.layerGroup();
// Feltnumrene blir uleselige på avstand, så de vises bare når kartet er zoomet inn
kart.on('zoomend', () => { if (kart.getZoom() >= 17) lagFelt.addTo(kart); else lagFelt.remove(); });
const ikon = (klasse, str) => L.divIcon({ className: 'merke ' + klasse, iconSize: [str, str] });

function tegnGraver() {
  lagGrav.clearLayers();
  for (const g of graver) {
    const m = Grav.maal(g, graver, gravlunder, feltdata);
    if (!m || (m.type !== 'grav' && g.id !== valgtId)) continue;
    const valgt = g.id === valgtId;
    const merke = L.marker(m.pos, { icon: ikon((m.type === 'grav' ? 'grav' : 'omtrent') + (valgt ? ' valgt' : ''), valgt ? 30 : 22), title: g.navn, alt: g.navn, draggable: valgt && flytter });
    merke.on('click', () => velg(g.id));
    merke.on('dragend', () => { const p = merke.getLatLng(); settPos(g, [p.lat, p.lng], null); });
    merke.addTo(lagGrav);
    if (valgt && min) tegnRute(g, m);
  }
}

/* ---------- Lagring ---------- */
function lagre() {
  planleggSynk();
  try { localStorage.setItem(NOKKEL, JSON.stringify(graver)); localStorage.setItem('gravkart-synk', JSON.stringify({ slettet, eier })); return true; }
  catch { $('kopistatus').textContent = 'Nettleseren lot meg ikke lagre. Last ned en kopi.'; return false; }
}
function settPos(g, pos, noyaktighet) {
  g.pos = pos; g.noyaktighet = noyaktighet; g.endret = Date.now(); flytter = false;
  lagre(); tegnAlt();
}

/* ---------- Lister ---------- */
const lund = id => gravlunder.find(g => g.id === id);
const kommuner = () => [...new Set(gravlunder.map(g => g.kommune))];
const sidetekst = g => Grav.iOslo(g) ? 'Feltkart' : g.utenKart ? 'Om plassen' : 'Oversiktskart';
const apneKommuner = {};
const GRAVSOK = {
  Oslo: ['https://grav.no/search?kom=0301', 'Søk etter gravlagte på grav.no'],
  Bergen: ['https://bergen.gravplassmyndighet.no/gravarkiv/gravsok', 'Søk etter gravlagte i Bergen'],
  'Lørenskog': ['https://grav.no/search?kom=3222', 'Søk etter gravlagte på grav.no'],
  // Fant ikke eget gravsøk for disse to
  Namsos: ['https://www.slektogdata.no/gravminner', 'Søk i Slekt og Datas gravminner'],
  Tysnes: ['https://www.slektogdata.no/gravminner', 'Søk i Slekt og Datas gravminner']
};
const TYPE = {
  grav: 'Nøyaktig plass er lagret.',
  felt: 'Viser omtrent midt i feltet, ikke selve graven. Finn raden og graven derfra.',
  nabo: 'Viser omtrent hvor feltet er, ut fra en annen grav du har lagret der.',
  gravlund: 'Viser bare midten av gravlunden, ikke hvor graven er. Trykk «Jeg står ved graven» når du har funnet den.'
};

function tegnLister() {
  $('graver').replaceChildren(...(graver.length ? graver.map(g => {
    const m = Grav.maal(g, graver, gravlunder, feltdata), l = lund(g.gravlund), f = Grav.iOslo(l) && Grav.felt(g.nummer);
    return el('li', {}, el('button', { class: 'rad', onclick: () => velg(g.id), 'aria-current': String(g.id === valgtId) },
      el('strong', {}, g.navn),
      el('span', {}, [l.navn, !Grav.iOslo(l) && l.kommune, f && 'felt ' + f, min && m && Grav.meter(Grav.avstand(min.pos, m.pos))].filter(Boolean).join(' · '))));
  }) : [el('li', { class: 'tom' }, 'Ingen graver ennå.')]));
  // Én gruppe per kommune. Med GPS kommer den nærmeste først.
  const grupper = kommuner().map(k => {
    const l = gravlunder.filter(g => g.kommune === k).map(g => ({ g, d: min ? Grav.avstand(min.pos, g.midt) : null }));
    if (min) l.sort((a, b) => a.d - b.d);
    return { k, l };
  });
  if (min) grupper.sort((a, b) => a.l[0].d - b.l[0].d);
  const apen = k => apneKommuner[k] ?? k === grupper[0].k;
  $('gravlunder').replaceChildren(...grupper.map(({ k, l }) => {
    const [url, tekst] = GRAVSOK[k];
    const d = el('details', {}, el('summary', {}, `${k} (${l.length})`),
      el('p', {}, el('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, tekst + ' (ny fane)')),
      el('ul', { class: 'liste' }, ...l.map(({ g, d }) => el('li', { class: 'lund' },
        el('button', { class: 'rad', onclick: () => visGravlund(g) }, el('strong', {}, g.navn), d === null ? '' : el('span', {}, Grav.meter(d))),
        g.side ? el('a', { href: g.side, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `${sidetekst(g)} for ${g.navn} (ny fane)` }, sidetekst(g)) : ''))));
    d.open = apen(k);
    d.firstChild.addEventListener('click', () => { apneKommuner[k] = !d.open; });
    return d;
  }));
}

function visGravlund(g) { kart.fitBounds(L.latLngBounds(g.omriss.flat()), { padding: [20, 20] }); $('kart').scrollIntoView({ block: 'nearest' }); }

function tegnVei() {
  const vei = $('vei'), g = graver.find(x => x.id === valgtId);
  if (!vei || !g) return;
  const m = Grav.maal(g, graver, gravlunder, feltdata);
  if (!min) { vei.replaceChildren('Slå på «Vis hvor jeg er» for avstand og retning.'); return; }
  const d = Grav.avstand(min.pos, m.pos), rute = finnRute(g, m);
  // Pila peker litt fram på stien. Ved slutten av stien peker den rett mot målet.
  const avSti = rute && Grav.avstand(min.pos, rute.linje[rute.ut]) < 8;
  const r = Grav.retning(min.pos, rute && !avSti ? Grav.framover(rute.linje, 15) : m.pos);
  const tekst = !rute ? `${Grav.meter(d)} mot ${Grav.himmel(r)}` : avSti || rute.inn === rute.ut ? `Gå av stien, ${Grav.meter(d)} mot ${Grav.himmel(r)}` : `${Grav.meter(rute.meter)} å gå, først mot ${Grav.himmel(r)}`;
  const pil = el('span', { class: 'pil', 'aria-hidden': 'true' }, '↑');
  pil.style.transform = `rotate(${r - (kompass ?? 0)}deg)`;
  const fremme = d <= Math.max(8, min.noyaktighet);
  vei.replaceChildren(pil, el('span', {}, el('strong', {}, fremme ? 'Du er omtrent fremme' : tekst),
    el('small', {}, rute ? 'Heltrukken strek følger stiene, stiplet er utenfor sti. ' : !veidata ? 'Luftlinje. Laster stiene … ' : veidata[g.gravlund] ? 'Luftlinje. Rute langs stiene vises når du er ved gravlunden. ' : 'Luftlinje. Får ikke vist stiene her nå. ', kompass === null ? 'Pila regner med at toppen av skjermen peker mot nord.' : 'Pila følger kompasset.')));
}

function tegnValgt() {
  const boks = $('valgt'), g = graver.find(x => x.id === valgtId);
  boks.hidden = !g;
  if (!g) { boks.replaceChildren(); document.querySelector('.kartdel').classList.remove('flytter'); return; }
  const m = Grav.maal(g, graver, gravlunder, feltdata), l = lund(g.gravlund), d = Grav.iOslo(l) ? Grav.deler(g.nummer) : null, f = d?.felt;
  const rad = (k, v) => v ? [el('dt', {}, k), el('dd', {}, v)] : [];
  boks.replaceChildren(
    el('h2', { id: 'vnavn', tabindex: '-1' }, g.navn),
    el('p', { id: 'valgtstatus', role: 'status' }, flytter ? 'Trykk i kartet der graven er. Du kan også flytte kartet så krysset står på graven, og velge «Bruk midten av kartet».' : ''),
    el('div', flytter ? { id: 'vei', hidden: '' } : { id: 'vei' }),
    flytter ? '' : el('p', { class: 'hjelp' }, TYPE[m.type] + (m.type === 'grav' && g.noyaktighet ? ` GPS-en var nøyaktig på ca. ${Math.round(g.noyaktighet)} m.` : '')),
    el('dl', {}, ...rad('Født og død', g.datoer), ...rad('Gravlund', l.navn), ...rad('Kommune', l.kommune), ...rad('Felt', f), ...rad('Rad', d?.rad), ...rad('Grav i raden', d?.grav), ...rad('Gravnummer', g.nummer), ...rad('Gravlagt med', g.med), ...rad('Notat', g.notat)),
    el('div', { class: 'knapper' },
      flytter ? '' : el('button', { class: 'primaer', onclick: lagreHer }, 'Jeg står ved graven'),
      el('button', { onclick: () => plasserIKart(g, !flytter), 'aria-pressed': String(flytter) }, flytter ? 'Avbryt plassering' : 'Plasser i kartet'),
      flytter ? el('button', { onclick: () => { const c = kart.getCenter(); settPos(g, [c.lat, c.lng], null); $('valgtstatus').textContent = 'Plassen er lagret.'; $('vnavn').focus(); } }, 'Bruk midten av kartet') : '',
      l.side ? el('a', { class: 'knapp', href: l.side, target: '_blank', rel: 'noopener noreferrer' }, sidetekst(l) + ' (ny fane)') : '',
      el('a', { class: 'knapp', href: `https://www.google.com/maps/dir/?api=1&destination=${m.pos.join(',')}`, target: '_blank', rel: 'noopener noreferrer' }, 'Reisevei i Google Maps (ny fane)'),
      el('button', { onclick: () => apne(g) }, 'Endre'),
      g.pos ? el('button', { onclick: () => settPos(g, null, null) }, 'Fjern lagret plass') : '',
      el('button', { onclick: () => slett(g) }, 'Slett')));
  document.querySelector('.kartdel').classList.toggle('flytter', flytter && !!g);
  tegnVei();
}
function tegnAlt() { tegnLister(); tegnValgt(); tegnGraver(); }

function velg(id) {
  valgtId = id; flytter = false; venter = null; tegnAlt();
  const g = graver.find(x => x.id === id), m = Grav.maal(g, graver, gravlunder, feltdata);
  if (m.type === 'gravlund') visGravlund(lund(g.gravlund)); else kart.setView(m.pos, 18);
  $('vnavn').focus({ preventScroll: true });
}
function slett(g) {
  if (!confirm(`Slette ${g.navn} fra listen?`)) return;
  graver = graver.filter(x => x !== g); slettet[g.id] = Date.now(); valgtId = null; lagre(); tegnAlt(); $('panel').focus();
}
kart.on('click', e => {
  const g = graver.find(x => x.id === valgtId);
  if (flytter && g) { settPos(g, [e.latlng.lat, e.latlng.lng], null); $('valgtstatus').textContent = 'Plassen er lagret.'; }
});

/* ---------- GPS og kompass ---------- */
function lagreHer() {
  venter = { id: valgtId, til: Date.now() + 60000 };
  $('valgtstatus').textContent = 'Venter på GPS. Bli stående ved graven.';
  if (min) provPlass(); else startGps();
}
function provPlass() {
  if (!venter) return;
  const g = graver.find(x => x.id === venter.id), si = t => { if ($('valgtstatus') && $('valgtstatus').textContent !== t) $('valgtstatus').textContent = t; };
  if (!g || g.id !== valgtId) { venter = null; return; }
  // Etter et minutt kan man ha gått videre, og da ville feil plass blitt lagret
  if (Date.now() > venter.til) { venter = null; si('GPS-en ble ikke nøyaktig nok. Prøv igjen, eller bruk «Plasser i kartet».'); return; }
  if (Date.now() - min.tid > 30000) return;
  if (min.noyaktighet > 30) { si('GPS-en er ikke nøyaktig nok ennå. Bli stående ved graven.'); return; }
  venter = null; settPos(g, min.pos, min.noyaktighet); $('valgtstatus').textContent = 'Plassen er lagret.';
}
function plasserIKart(g, pa) {
  venter = null; flytter = pa; tegnAlt();
  if (!pa) { $('vnavn').focus(); return; }
  $('kart').focus({ preventScroll: true }); // piltastene flytter kartet
  const m = Grav.maal(g, graver, gravlunder, feltdata);
  if (m.type === 'gravlund') visGravlund(lund(g.gravlund)); else { kart.setView(m.pos, 19); $('kart').scrollIntoView({ block: 'nearest' }); }
}
function startGps() {
  if (vakt !== null) return;
  if (!navigator.geolocation || !window.isSecureContext) { $('gpsstatus').textContent = 'GPS krever at siden åpnes med https.'; return; }
  $('gpsstatus').textContent = 'Finner posisjonen …';
  let forste = true;
  vakt = navigator.geolocation.watchPosition(p => {
    min = { pos: [p.coords.latitude, p.coords.longitude], noyaktighet: p.coords.accuracy, tid: p.timestamp };
    $('gpsstatus').textContent = `Nøyaktig på ca. ${Math.round(min.noyaktighet)} m`;
    lagMeg.clearLayers();
    L.circle(min.pos, { radius: min.noyaktighet, weight: 1, color: '#1b5fa8', fillOpacity: .12, interactive: false }).addTo(lagMeg);
    L.marker(min.pos, { icon: ikon('meg', 18), interactive: false, keyboard: false, alt: 'Du er her' }).addTo(lagMeg);
    // Listene tegnes bare om når fokus ikke står i dem, så tastaturbrukere ikke mister plassen
    if (forste || !document.activeElement.closest('.liste, #gravlunder')) tegnLister();
    tegnVei(); tegnGraver(); provPlass();
    if (forste) { forste = false; if (!valgtId) kart.setView(min.pos, 15); }
  }, f => {
    $('gpsstatus').textContent = f.code === 1 ? 'Du har ikke gitt tilgang til posisjon. Slå det på i nettleseren.' : 'Får ikke tak i posisjonen akkurat nå.';
    if (f.code === 1) { const v = venter; stoppGps(true); if (v && $('valgtstatus')) $('valgtstatus').textContent = 'Appen fikk ikke posisjonen din. Bruk «Plasser i kartet».'; }
  }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
  $('gps').setAttribute('aria-pressed', 'true'); $('gps').textContent = 'Skjul hvor jeg er';
}
function stoppGps(behold) {
  if (vakt !== null) navigator.geolocation.clearWatch(vakt);
  vakt = null; min = null; venter = null; lagMeg.clearLayers();
  $('gps').setAttribute('aria-pressed', 'false'); $('gps').textContent = 'Vis hvor jeg er';
  if (!behold) $('gpsstatus').textContent = '';
  tegnAlt();
}
function kompassInn(e) {
  let k = null;
  if (Number.isFinite(e.webkitCompassHeading)) k = e.webkitCompassHeading;
  else if (e.absolute && Number.isFinite(e.alpha)) k = 360 - e.alpha;
  if (k === null) return;
  const ny = (k + (screen.orientation?.angle || 0)) % 360;
  if (kompass === null || Math.abs(ny - kompass) > 3) { kompass = ny; tegnVei(); }
}
async function startKompass() {
  try {
    const D = window.DeviceOrientationEvent;
    if (D?.requestPermission && await D.requestPermission() !== 'granted') return;
    addEventListener('ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation', kompassInn);
  } catch { /* uten kompass viser pila retning fra nord */ }
}
$('gps').addEventListener('click', () => { if (vakt !== null) stoppGps(); else { startKompass(); startGps(); } });

/* ---------- Skjema ---------- */
let utenNummer = false;
function visSkjemadeler() {
  $('nrdel').hidden = utenNummer; $('stedsvalg').hidden = !utenNummer;
  $('navnetikett').textContent = utenNummer ? 'Navn' : 'Navn (kan stå tomt)';
  $('dtittel').textContent = redigerer ? 'Endre grav' : utenNummer ? 'Legg til uten gravnummer' : 'Legg til grav';
}
function brukUtenNummer() {
  utenNummer = true; $('fnummer').value = ''; $('nrstatus').textContent = ''; $('feil').textContent = '';
  // Er man på en gravlund, er det mest sannsynlig den det gjelder
  if (min && !$('fgravlund').value) {
    const n = gravlunder.map(g => ({ g, d: Grav.avstand(min.pos, g.midt) })).sort((a, b) => a.d - b.d)[0];
    if (n.d < 700) $('fgravlund').value = n.g.id;
  }
  visSkjemadeler(); $('fnavn').focus();
}
function apne(g) {
  redigerer = g || null; utenNummer = false;
  $('skjema').reset(); $('feil').textContent = ''; $('nrstatus').textContent = ''; autoGravlund = '';
  visSkjemadeler();
  $('limdel').hidden = !!g;
  if (g) for (const k of ['navn', 'datoer', 'gravlund', 'nummer', 'med', 'notat']) $('f' + k).value = g[k];
  $('dialog').showModal();
  if (!g) $('fnummer').focus();
}
$('ny').addEventListener('click', () => apne());
$('nyuten').addEventListener('click', () => { apne(); brukUtenNummer(); });
$('utennr').addEventListener('click', brukUtenNummer);
$('avbryt').addEventListener('click', () => $('dialog').close());
let autoGravlund = ''; // gravlunden appen selv valgte, så brukerens eget valg ikke overstyres
function lesNummer(e) {
  const f = $('fnummer');
  const valgt = lund($('fgravlund').value);
  if (valgt && !Grav.iOslo(valgt)) { $('nrstatus').textContent = ''; return; } // nummeret står slik det er skrevet
  // Bare når man skriver på slutten, ellers blir det umulig å slette og rette
  if (e?.inputType === 'insertText' && f.selectionStart === f.value.length) f.value = Grav.underveis(f.value);
  const ny = Grav.formater(f.value);
  if (ny !== f.value && f.selectionStart === f.value.length) f.value = ny;
  const d = Grav.deler(ny), v = $('fgravlund');
  if (!d) { $('nrstatus').textContent = ''; return; }
  if (!v.value || v.value === autoGravlund) { autoGravlund = Grav.gjenkjenn(ny, graver); v.value = autoGravlund; }
  const g = lund(v.value), sted = `felt ${d.felt}, rad ${d.rad}, grav ${d.grav}`;
  if (!g) $('nrstatus').textContent = `Det er ${sted}. Velg gravlund under, så husker appen den til neste gang.`;
  else if (feltdata[g.id] && !feltdata[g.id][d.felt]) $('nrstatus').textContent = `${g.navn}, ${sted}. Fant ikke feltet i kartet. Sjekk nummeret og gravlunden.`;
  else $('nrstatus').textContent = `${g.navn}, ${sted}.`;
}
function brukTekst(tekst) {
  const d = Grav.lesTekst(tekst, gravlunder);
  if (!d.nummer && !d.navn) { $('nrstatus').textContent = 'Fant ikke noe gravnummer i det du kopierte.'; return; }
  for (const k of Object.keys(d)) if (d[k]) $('f' + k).value = d[k];
  lesNummer();
  $('nrstatus').textContent = d.navn ? `${d.navn}. ${$('nrstatus').textContent}` : `${$('nrstatus').textContent} Navnet var ikke med i det du kopierte.`;
}
$('fnummer').addEventListener('input', lesNummer);
$('fgravlund').addEventListener('change', lesNummer);
$('fnummer').addEventListener('paste', e => {
  const t = e.clipboardData.getData('text');
  if (Grav.lesTekst(t, gravlunder).nummer) { e.preventDefault(); brukTekst(t); }
});
$('limknapp').addEventListener('click', async () => {
  try { brukTekst(await navigator.clipboard.readText()); }
  catch { $('nrstatus').textContent = 'Fikk ikke lest det du kopierte. Hold fingeren i feltet og velg Lim inn.'; $('fnummer').focus(); }
});
$('skjema').addEventListener('submit', e => {
  e.preventDefault();
  const v = k => $('f' + k).value.trim();
  if (!v('gravlund') || !(v('nummer') || v('navn'))) { $('feil').textContent = !v('gravlund') ? 'Velg gravlund.' : utenNummer ? 'Skriv navnet.' : 'Fyll ut gravnummer eller navn.'; $(!v('gravlund') ? 'fgravlund' : utenNummer ? 'fnavn' : 'fnummer').focus(); return; }
  const data = Object.fromEntries(['navn', 'datoer', 'gravlund', 'nummer', 'med', 'notat'].map(k => [k, v(k)]));
  if (Grav.iOslo(lund(data.gravlund))) data.nummer = Grav.formater(data.nummer);
  if (!data.navn) data.navn = 'Grav ' + data.nummer;
  let g = redigerer;
  if (g) { if (g.gravlund !== data.gravlund) { g.pos = null; g.noyaktighet = null; } Object.assign(g, data); }
  else { g = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), pos: null, noyaktighet: null, ...data }; graver.push(g); }
  g.endret = Date.now();
  const sted = !redigerer && utenNummer && new FormData($('skjema')).get('sted');
  lagre(); $('dialog').close(); velg(g.id);
  if (sted === 'her') lagreHer(); else if (sted === 'kart') plasserIKart(g, true);
});

/* ---------- Grav sendt fra en knapp i nettleseren ---------- */
// Teksten ligger etter # i adressen og sendes derfor aldri til en server. Skjemaet fylles bare ut, brukeren lagrer selv.
const MOTTAK = 'https://gladesigner.github.io/gravkart/#lim=';
const SENDT = `'${MOTTAK}'+encodeURIComponent(document.body.innerText.slice(0,6000))`;
function taImot() {
  if (!location.hash.startsWith('#lim=')) return;
  let t = '';
  try { t = decodeURIComponent(location.hash.slice(5)).slice(0, 6000); } catch { /* ødelagt adresse gir meldingen under */ }
  history.replaceState(null, '', location.pathname + location.search); // ellers kommer skjemaet igjen ved omlasting
  if ($('dialog').open) $('dialog').close();
  apne(); brukTekst(t);
}
addEventListener('hashchange', taImot);
for (const [id, kode] of [['kopiermobil', `completion(${SENDT})`], ['kopierpc', `javascript:void(location.href=${SENDT})`]]) {
  $(id).addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(kode); $('hentstatus').textContent = 'Koden er kopiert.'; }
    catch { $('hentstatus').textContent = 'Fikk ikke kopiert. Merk og kopier koden under.'; $('hentkode').textContent = kode; $('hentkode').hidden = false; }
  });
}

/* ---------- Sikkerhetskopi ---------- */
$('eksport').addEventListener('click', () => {
  const u = URL.createObjectURL(new Blob([JSON.stringify(graver, null, 1)], { type: 'application/json' }));
  el('a', { href: u, download: 'gravkart-kopi.json' }).click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
});
$('import').addEventListener('change', async e => {
  const fil = e.target.files[0]; if (!fil) return;
  try {
    const inn = Grav.vask(JSON.parse(await fil.text()), gravlunder), kjente = new Set(graver.map(g => g.id));
    const nye = inn.filter(g => !kjente.has(g.id));
    for (const g of nye) if (slettet[g.id]) { delete slettet[g.id]; g.endret = Date.now(); } // hentet tilbake med vilje
    graver.push(...nye); lagre(); tegnAlt();
    $('kopistatus').textContent = `Hentet inn ${nye.length} nye graver. ${inn.length - nye.length} fantes fra før.`;
  } catch { $('kopistatus').textContent = 'Filen kunne ikke leses som en kopi fra Gravkart.'; }
  e.target.value = '';
});

/* ---------- Innlogging og synk ---------- */
let synker = false, igjen = false, synkur = null;
const synkSi = t => { $('synkstatus').textContent = t; };
function planleggSynk() { if (bruker) { clearTimeout(synkur); synkur = setTimeout(synk, 1500); } }
async function synk() {
  if (!bruker) return;
  if (synker) { igjen = true; return; }
  synker = true; clearTimeout(synkur);
  const hvem = bruker;
  try {
    const fra = await sky.hent(hvem.id);
    if (bruker !== hvem) return;
    const for_ = JSON.stringify(graver), r = Grav.flett(graver, slettet, fra, gravlunder);
    if (JSON.stringify(r.graver) !== for_) {
      // Behold objektene som finnes, så et åpent skjema fortsatt peker på riktig grav
      const gamle = new Map(graver.map(g => [g.id, g]));
      graver = r.graver.map(g => gamle.has(g.id) ? Object.assign(gamle.get(g.id), g) : g);
      if (redigerer && !graver.includes(redigerer)) redigerer = null;
      if (!graver.some(g => g.id === valgtId)) valgtId = null;
      const iKortet = $('valgt').contains(document.activeElement), iListen = $('graver').contains(document.activeElement);
      tegnAlt();
      if (iKortet || iListen) (iKortet && valgtId ? $('vnavn') : $('panel')).focus({ preventScroll: true });
    }
    slettet = r.slettet;
    lagre(); clearTimeout(synkur);
    if (r.opp.length) await sky.lagre(hvem.id, r.opp);
    if (bruker === hvem) synkSi(`Logget inn som ${hvem.epost}. Synket kl. ${new Date().toLocaleTimeString('nb', { hour: '2-digit', minute: '2-digit' })}.`);
  } catch {
    if (bruker === hvem) synkSi(navigator.onLine ? `Logget inn som ${hvem.epost}. Synken feilet. Gravene er trygge på denne enheten.` : 'Uten nett. Endringene synkes når du er på nett igjen.');
  } finally {
    synker = false;
    if (igjen) { igjen = false; planleggSynk(); }
  }
}
function brukerEndret(b) {
  if (b && eier && eier !== b.id && graver.length) {
    // En annen konto har brukt enheten: ikke bland gravene deres
    if (!confirm('Gravene på denne enheten hører til en annen konto. Fjerne dem herfra og hente dine?')) { sky.loggUt(); return; }
    graver = []; slettet = {}; valgtId = null;
  } else if (b && eier && eier !== b.id) slettet = {};
  bruker = b;
  if (b) { eier = b.id; lagre(); }
  $('innut').textContent = b ? 'Logg ut' : 'Logg inn'; $('synknaa').hidden = !b;
  synkSi(b ? `Logget inn som ${b.epost}. Synker …` : 'Ikke logget inn. Gravene ligger bare på denne enheten.');
  tegnAlt();
  if (b) synk();
}
async function loggUt() {
  if (!confirm('Logge ut? Gravene fjernes fra denne enheten, men ligger fortsatt på kontoen din.')) return;
  // Fjern bare når alt beviselig er lagret i skyen
  try {
    const hvem = bruker, r = Grav.flett(graver, slettet, await sky.hent(hvem.id), gravlunder);
    if (r.opp.length) await sky.lagre(hvem.id, r.opp);
  } catch { synkSi('Fikk ikke synket, så du er fortsatt logget inn. Prøv igjen når du er på nett.'); return; }
  clearTimeout(synkur); await sky.loggUt();
  graver = []; slettet = {}; eier = null; valgtId = null; lagre(); tegnAlt();
}
const FEIL = {
  'auth/invalid-credential': 'Feil e-post eller passord.', 'auth/wrong-password': 'Feil e-post eller passord.', 'auth/user-not-found': 'Feil e-post eller passord.', 'auth/invalid-email': 'E-postadressen er ikke gyldig.',
  'auth/too-many-requests': 'For mange forsøk. Vent litt og prøv igjen.', 'auth/network-request-failed': 'Får ikke kontakt. Sjekk nettet.',
  'auth/user-disabled': 'Kontoen er stengt.'
};
const feilTekst = f => FEIL[f.code] || 'Det gikk ikke. Prøv igjen.';
$('innut').addEventListener('click', () => { if (bruker) loggUt(); else { $('ifeil').textContent = ''; $('innlogging').showModal(); } });
$('synknaa').addEventListener('click', () => { synkSi('Synker …'); synk(); });
$('iavbryt').addEventListener('click', () => $('innlogging').close());
$('innlogging').addEventListener('close', () => { $('ipassord').value = ''; });
$('iskjema').addEventListener('submit', async e => {
  e.preventDefault();
  if (!$('iepost').value.trim() || !$('ipassord').value) { $('ifeil').textContent = 'Fyll ut e-post og passord.'; return; }
  try { await sky.loggInn($('iepost').value.trim(), $('ipassord').value); $('innlogging').close(); }
  catch (f) { $('ifeil').textContent = feilTekst(f); }
});
$('glemt').addEventListener('click', async () => {
  if (!$('iepost').value.trim()) { $('ifeil').textContent = 'Skriv e-postadressen først.'; $('iepost').focus(); return; }
  try { await sky.glemt($('iepost').value.trim()); $('ifeil').textContent = 'Finnes kontoen, får du en e-post med lenke til nytt passord.'; }
  catch (f) { $('ifeil').textContent = feilTekst(f); }
});
addEventListener('online', planleggSynk);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') planleggSynk(); });
async function startSky() {
  const r = await fetch('firebase.json'), konfig = r.ok ? await r.json() : null;
  if (!konfig?.apiKey) return; // ikke satt opp: appen virker som før
  await new Promise((ok, feil) => document.body.append(Object.assign(document.createElement('script'), { src: 'sky.js', onload: ok, onerror: feil })));
  $('synk').hidden = false; synkSi('Sjekker innlogging …');
  sky = Sky.start(konfig, brukerEndret);
}

/* ---------- Start ---------- */
$('versjon').textContent = `Gravkart v${VERSJON} · ${VERSJONSDATO}`;
(async () => {
  try {
    [gravlunder, feltdata] = await Promise.all(['gravlunder.json', 'felt.json'].map(async u => { const r = await fetch(u); if (!r.ok) throw new Error(u); return r.json(); }));
  } catch { $('gpsstatus').textContent = 'Fikk ikke lastet gravlundene. Last siden på nytt.'; return; }
  // Rutene er et tillegg: uten dem vises luftlinje
  fetch('veier.json').then(r => r.ok ? r.json() : {}).then(d => { veidata = d; if (min) { tegnVei(); tegnGraver(); } }).catch(() => { veidata = {}; if (min) tegnVei(); });
  try { graver = Grav.vask(JSON.parse(localStorage.getItem(NOKKEL) || '[]'), gravlunder); } catch { graver = []; }
  try { const s = JSON.parse(localStorage.getItem('gravkart-synk')); if (s) { slettet = s.slettet || {}; eier = s.eier || null; } } catch { /* tom synkstatus */ }
  $('fgravlund').append(el('option', { value: '' }, 'Velg gravlund'), ...kommuner().map(k => el('optgroup', { label: k }, ...gravlunder.filter(g => g.kommune === k).map(g => el('option', { value: g.id }, g.navn)))));
  for (const g of gravlunder) L.polygon(g.omriss.map(r => [r]), { color: '#2f4a3c', weight: 2, fillOpacity: .06, interactive: false }).addTo(lagGravlund);
  for (const felter of Object.values(feltdata)) for (const [nr, pos] of Object.entries(felter)) {
    L.marker(pos, { icon: L.divIcon({ className: 'feltnr', html: el('span', {}, nr), iconSize: [40, 20] }), interactive: false, keyboard: false }).addTo(lagFelt);
  }
  tegnAlt(); taImot();
  startSky().catch(() => { $('synk').hidden = false; $('innut').hidden = true; synkSi('Synk er ikke tilgjengelig nå. Appen virker som vanlig.'); });
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
