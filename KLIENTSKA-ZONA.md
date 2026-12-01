# Klientská zóna Detede — jak ji zprovoznit

Zóna je hotová v kódu, ale potřebuje **Supabase** (účty, ceník, objednávky, soubory) a pro e-maily
**Resend**. Dokud v `assets/js/klient-config.js` nejsou vyplněné klíče, web běží jako dřív
(nezávazná poptávka) a `klient.html` ukazuje „Klientská zóna se připravuje“.

## Co klient umí
- Přihlásí se v **klient.html** (e-mail + heslo). Registrace je vypnutá, účty zakládá jen majitel.
- V **katalogu kolejnic** vidí cenu podle svého ceníku a tlačítko **Přidat do košíku**.
- V zóně má **Košík** (množství, mazání, poznámka, odeslání), **Objednávky** (historie)
  a **Ke stažení** (soubory jen pro partnery).
- Objednávka se uloží do databáze a odejde e-mailem na **perlik@detede.cz** (testovací režim
  před napojením na PREMIER).

---

## 1. Supabase projekt (jednorázově, cca 10 minut)
1. Na [supabase.com](https://supabase.com) → **New project**, název `detede`, region **Central EU (Frankfurt)**.
2. **SQL Editor → New query** → vložit celý soubor `supabase/schema.sql` → **Run**.
   Vytvoří tabulky, zabezpečení, bucket „klienti“ a ukázkový ceník N1-11-S-BL.
3. **Authentication → Sign In / Providers**: vypnout **Allow new users to sign up**
   (nikdo cizí si účet nezaloží). Email provider nechat zapnutý.
4. **Authentication → URL Configuration**:
   - Site URL: adresa webu (např. `https://detede.netlify.app`, později `https://www.detede.cz`)
   - Redirect URLs: `https://…/klient.html` a pro testy `http://localhost:5173/klient.html`
   (kvůli odkazu „Zapomněli jste heslo?“).
5. **Project Settings → API**: zkopírovat **Project URL** a **publishable (anon) key**
   do `assets/js/klient-config.js`. *Nikdy tam nedávat secret / service_role klíč.*

## 2. Správce a klienti — stránka **spravce.html**
Klienty, objednávky, ceník i soubory spravuje správce na stránce **Správa** (`spravce.html`):
- **Klienti → Nový klient**: firma, e-mail, kontakt, telefon, IČO, sleva v %. Heslo se **vygeneruje samo**
  a ukáže se **jen jednou** i s hotovou zprávou pro klienta (tlačítko „Kopírovat zprávu pro klienta“).
- **Nové heslo**: vygeneruje klientovi nové (staré přestane platit). **Zablokovat / Odblokovat** přístup.
- **Objednávky**: všechny objednávky, změna stavu (nová → přijatá → vyřízená / zrušená).
- **Ceník**: přidání a úprava cen po pásmech délky, mazání.
- **Soubory**: nahrávání a mazání souborů ke stažení, složky.

Účty zakládá serverová funkce **`admin-klienti`** (Supabase → Edge Functions), ověřuje, že ji volá správce.
U funkcí je vypnuté „Verify JWT with legacy secret“ — přihlášení si funkce kontroluje sama.

**Prvního správce** (jednou): v Supabase **Authentication → Users → Add user → Create new user**
(svůj e-mail + heslo, **Auto Confirm User**), pak v SQL Editoru:
```sql
insert into public.admins (id) select id from auth.users where email = 'vas@email.cz';
```
Správce může být zároveň klient (stačí mu přidat řádek v `clients`).

## 3. Ceník
Tabulka **prices**: `code` = kód sestavy **bez délky** (stejný, jaký web skládá), `max_len_cm` = horní
hranice pásma, `price_czk` = cena za kus. Pro délku se vezme nejbližší vyšší pásmo.
```sql
insert into public.prices (code, max_len_cm, price_czk) values
  ('B1-21-S-BL', 100, 0), ('B1-21-S-BL', 150, 0) -- … doplnit skutečné ceny
on conflict (code, max_len_cm) do update set price_czk = excluded.price_czk;
```
Kódy, které v ceníku nejsou, se zobrazí jako **„Cena na dotaz“** a objednat je jde i tak.
Zatím je vyplněná jen **N1-11-S-BL** z katalogu Line (str. 6). Barvy v kódu: BL bílá, CE černá,
BN, BH, BB, u B1 NE/BE (elox — kódy ověřit).
**Otázka k ověření:** jsou ceny v katalogu s DPH, nebo bez? Web teď DPH neuvádí.

## 4. Ke stažení
**Storage → klienti** → nahrát soubory (jdou i složky). Vidí je jen přihlášení klienti,
odkaz ke stažení platí 5 minut.

## 5. E-mail s objednávkou (Resend)
1. Účet na [resend.com](https://resend.com) → **API Keys → Create**.
   *Bez ověřené domény posílá Resend jen na e-mail, pod kterým je účet založený* — buď účet
   založit na **perlik@detede.cz**, nebo v Resendu ověřit doménu **detede.cz** (DNS záznamy).
2. Supabase → **Edge Functions → Deploy a new function → Via Editor**, název **`objednavka-email`**,
   vložit obsah `supabase/functions/objednavka-email/index.ts` → Deploy.
3. **Edge Functions → Secrets**:
   - `RESEND_API_KEY` = klíč z Resendu
   - `ORDER_EMAIL` = `perlik@detede.cz`
   - `ORDER_FROM` = `Detede objednávky <onboarding@resend.dev>` (po ověření domény např. `objednavky@detede.cz`)

Když e-mail selže, objednávka zůstane uložená (tabulka **orders**, sloupec `email_sent_at` je prázdný).

## 6. Stav objednávky
**Table Editor → orders → status**: `nova` → `prijata` → `vyrizena` (nebo `zrusena`). Klient stav vidí v historii.

## 7. Nasazení (Netlify Drop)
Přibalit `klient.html`, `assets/js/klient.js`, `assets/js/klient-config.js`, `assets/css/klient.css`.
Složku `supabase/` na web nedávat (není potřeba, jen podklad pro Supabase).

## Bezpečnost (audit 1. 12. 2026)
Ověřeno útoky zvenku:
- **Nepřihlášený** nedostane nic: ceník, objednávky, klienty, soubory, registraci, funkce (401 / permission denied).
- **Přihlášený, ale cizí účet** (ne klient, ne správce): vidí 0 řádků všude, nic nezmění, neudělá se klientem ani správcem.
- **Klient** vidí jen svoje objednávky; ceny počítá server. Podvržená cena (drahý kód s cenou levného,
  kratší délka, nesmyslný kód, záporné množství, obří data) → **odmítnuto**.
- **Adresa pro PREMIER**: klíč 256 bitů; špatný klíč 401. **Povolené IP adresy** (Správa → PREMIER):
  uniklá adresa z jiného počítače → 403 a pokus se zapíše („Odmítnutý pokus“).
- **Stránky Správa a klientská zóna**: CSP — data nejde odeslat na cizí server (ověřeno: fetch i obrázek zablokovány);
  knihovna Supabase s kontrolou otisku (SRI) — podvržená verze z CDN se nespustí; vše, co píší klienti,
  se do stránek vkládá ošetřené (XSS).
- **Netlify** (`_headers`): zákaz vkládání do cizích stránek (clickjacking), nosniff, HSTS, Správa a zóna se necachují
  a nejsou ve vyhledávačích.

Doporučení pro správce: **silné heslo** k účtu správce i k Supabase (ideálně správce hesel), po prvním stažení
PREMIERem nastavit **povolenou IP**, při podezření **vygenerovat nový klíč**, testovací CSV soubory po testech smazat.

## 8. PREMIER — import objednávek
Serverová funkce **`premier-objednavky`** vrací objednávky jako CSV přesně ve formátu importu
PREMIERu (e-shop → „Vstupní údaje – Objednávky / odběratelé“), jeden údaj na řádek:
`tabulka;číslo objednávky;název údaje;hodnota;[číslo položky];[číslo rozčlenění]`.

### Co se posílá
| PREMIER | Odkud z webu |
|---|---|
| `OB_IN` OBJEDNAVKA | `WEB-<číslo objednávky>` |
| `OB_IN` DATUM_VYS / CAS | datum a čas odeslání (DD.MM.RRRR, HH:MM:SS) |
| `OB_IN` NAZEV_ODB, ICO_ODB, PRIJ_ODB, TEL_ODB, EMAIL_ODB | údaje klienta ze Správy |
| `OB_IN` POZNAMKA | poznámka k objednávce |
| `POL_OBIN` TEXT | model · barva · montáž · rozměr · poznámka k položce |
| `POL_OBIN` TEXT_2 | celý náš kód, např. `B1-21-S-BL-300` |
| `POL_OBIN` SCISLO | číslo skladové karty z tabulky **premier_codes** (když je vyplněné) |
| `POL_OBIN` MNOZSTVI, MJ | počet kusů, MJ z premier_codes (jinak `ks`) |
| `POL_OBIN` CENA_MJ, CENA | cena z ceníku klienta (u „na dotaz“ prázdné) |
| `POL_OBIN` DALSI_N1 | délka kolejnice v metrech |
| `POL_OBIN` DALSI_C1 / DALSI_C2 | poznámka k položce / kód bez délky |
| `POL_SDT` (jen s `?sdt=1`) | barva, rozměr, poznámka jako rozčlenění |

Zrušené objednávky se neposílají. Každá objednávka se automaticky pošle **jen jednou**
(po stažení se označí `premier_exported_at`, ve Správě u ní svítí „v PREMIERu“).

### Ruční test (hned)
**Správa → Objednávky → „Stáhnout CSV pro PREMIER“.** Volby: „i už předané“ (stáhne vše),
„označit jako předané“ (jinak se nic neoznačí). Soubor jde ručně naimportovat do PREMIERu.

### Automaticky (PREMIER si stahuje sám)
Vše je ve **Správě → záložka PREMIER**:
- **Vygenerovat klíč** → objeví se hotová **www adresa** (s tajným klíčem), tlačítkem **Kopírovat** ji vložíte do PREMIERu.
  Nový klíč = stará adresa přestane fungovat.
- **Vyzkoušet adresu** zavolá adresu přesně jako PREMIER, ale nic neoznačí — ukáže, kolik objednávek by PREMIER dostal.
- **Poslední stažení PREMIERem** a **Čeká na předání** — přehled, že import běží.
- **Skladové karty (SCISLO)** — ke každému našemu kódu (bez délky) číslo karty v PREMIERu a MJ; kódy z objednávek
  se nabízejí samy. Smazáním čísla se přiřazení zruší.

(Klíč jde nastavit i v Supabase → Edge Functions → Secrets jako `PREMIER_TOKEN`; platí oba.
U funkce **premier-objednavky** je vypnuté „Verify JWT with legacy secret“ — přístup hlídá klíč.)

V PREMIERu **Definice publikace → Vstupní údaje – Objednávky / odběratelé**:
   - ☑ **Povoleno k přenosu objednávek**
   - Způsob stažení: **z www adresy**
   - Název a umístění souboru (www adresa): **zkopírovat ze Správy → PREMIER**
     (tvar `https://ujhpuuxmzamgsxnqpmre.supabase.co/functions/v1/premier-objednavky?klic=<klíč>`)
   - Importní můstek: **prázdné** (soubor je ve standardu PREMIER)
   - Formát data: **DD.MM.RRRR** · Text: **UTF-8**
   - Cílová dokladová řada a číslo skladu: podle Detede (v souboru se neposílají)
   - Potvrzující CSV: **nezaškrtávat** (přes www adresu nejde)
   - Partnery slučovat: **dle názvu, IČ nebo e-mailu** (klienti bez IČ se spárují e-mailem)
   - „Povolit aktualizovat ostatní údaje v adresáři partnerů“: **ne**

**Stav (1. 12. 2026):** ruční import testovací objednávky WEB-3 do PREMIERu **prošel** včetně diakritiky.
Testovací objednávky 1–3 jsou označené jako předané (PREMIER je automaticky nestáhne).

**Zbývá s PREMIERem:** desetinná tečka v číslech (zkontrolovat ceny po importu), zda kolejnice v **ks**
(sestava dané délky) nebo v **m**, a doplnit čísla karet ve Správě → PREMIER podle `PREMIER-priprava-katalog.md`.
Adresy klientů (ulice, PSČ, město) web zatím nemá — partner se páruje podle názvu, IČ nebo e-mailu.
