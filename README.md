# Gravkart

Privat hobbyprosjekt. Finn veien til en grav i Oslo, Bergen, Lørenskog, Namsos eller Tysnes med kart og GPS.
Uten innlogging lagres gravene bare i din egen nettleser. Med innlogging lagres de
også i Google Firebase, der bare eieren av kontoen kan lese dem.

Verdiene i `firebase.json` er offentlige av natur: de peker ut prosjektet, men gir
ikke tilgang. Tilgangen styres av innlogging og regler hos Firebase.

Kjør lokalt: `python3 -m http.server 8741`

## Kilder
- Omriss av gravlunder og gangveier: © OpenStreetMap-bidragsytere, ODbL 1.0
- Kart: OpenStreetMap og Kartverket (CC BY 4.0)
- Feltnumre: omtrentlige posisjoner lest av fra Oslo kommunes feltkart
- Leaflet 1.9.4, BSD-2-Clause (se `leaflet/LICENSE`)
- Firebase JS SDK 13.5.1, Apache-2.0 (bygd inn i `sky.js`)
