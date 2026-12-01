# Návod: napojení objednávek z webu Detede do PREMIERu

Objednávky, které klienti odešlou v klientské zóně webu, si PREMIER **sám stahuje z www adresy**
jako soubor CSV ve formátu importu PREMIER (e-shop). Každou objednávku dostane **jen jednou**.

Celé nastavení zabere cca 10 minut. Potřebujete:
- přístup do **Správy** webu (správce, např. perlikjara@gmail.com),
- v PREMIERu právo upravovat **definici publikace e-shopu**.

---

## Krok 1 — Zkopírujte www adresu ze Správy webu

1. Otevřete **Správu**: `…/spravce.html` (teď `http://localhost:5173/spravce.html`, po nasazení adresa webu + `/spravce.html`).
2. Přihlaste se účtem správce.
3. Klikněte nahoře na záložku **PREMIER** (poslední vpravo).
4. V kartě **Napojení na PREMIER** musí svítit **Připraveno**.
   - Pokud svítí **Klíč chybí**, klikněte na **Vygenerovat klíč**.
5. Klikněte na **Kopírovat** u pole *„Název a umístění souboru objednávek (www adresa)“*.
   Adresa je teď ve schránce. Vypadá takto (místo teček je dlouhý tajný klíč):

   ```
   https://ujhpuuxmzamgsxnqpmre.supabase.co/functions/v1/premier-objednavky?klic=••••••••
   ```
6. (Volitelně) Klikněte na **Vyzkoušet adresu (bez označení)** — ukáže, kolik objednávek by si PREMIER teď stáhl.
   Nic se tím neoznačí.

> ⚠️ Adresu nikomu neposílejte, je v ní klíč. Když unikne, klikněte na **Vygenerovat nový klíč**
> a novou adresu vložte do PREMIERu (stará přestane fungovat).

---

## Krok 2 — Nastavení v PREMIERu

1. V PREMIERu otevřete **definici publikace e-shopu** (okno **„Definice nové publikace“**, případně úpravu
   existující publikace).
2. Přepněte na záložku **„Vstupní údaje - Objednávky / odběratelé“** (třetí záložka vpravo nahoře).
3. Nastavte pole přesně takto:

| Pole v okně PREMIERu | Nastavení |
|---|---|
| **Povoleno k přenosu objednávek z ftp serveru** | ☑ **zaškrtnout** (zapíná přenos objednávek, platí i pro www adresu) |
| **Způsob stažení souboru objednávek** | ◉ **z www adresy** |
| Na začátek ftp umístění připojit jméno ftp | ☐ nechat nezaškrtnuté |
| **Název a umístění souboru objednávek (www adresa)** | **vložit adresu z kroku 1** (Ctrl + V) |
| Název importního můstku | **nechat prázdné** — soubor je ve standardu PREMIER |
| **Formát datumových údajů v souboru objednávek** | ◉ **DD.MM.RRRR (den, měsíc, rok)** |
| **Textové údaje jsou na www ve formátu** | ◉ **UTF-8** |
| **Cílová dokladová řada objednávek** | tlačítkem **…** vyberte řadu, do které mají objednávky z webu padat (doporučení: založit si vlastní řadu jen pro web) |
| **Číslo skladu** | sklad, ze kterého se kolejnice vydávají (výchozí **1**) |
| Po úspěšném načtení do systému přenést na server potvrzující csv soubor | ☐ **nezaškrtávat** — při stahování z www adresy se nepoužívá |
| Fixní název / Název + přípona | nevyplňovat (patří k potvrzujícímu souboru) |
| **Slučování partnerů** | ◉ **Partnery slučovat dle názvu, IČ nebo e-mailu (u zákazníků bez IČ)** |
| Povolit aktualizovat ostatní údaje v adresáři partnerů | ☐ nezaškrtávat (web nepřepisuje údaje partnerů v PREMIERu) |
| U importu sad automaticky zahrnout komponenty | ☐ nezaškrtávat |

4. Klikněte na **Uložit** (F2).

---

## Krok 3 — První stažení a kontrola

1. V PREMIERu spusťte přenos / načtení objednávek z této publikace.
2. Zkontrolujte, že přibyla objednávka **WEB-4** (testovací objednávka čeká na první stažení):
   - odběratel **Testovací klient**, kontakt Jaroslav Perlík,
   - položka **N1-Napoli … 290 cm · Obývák – E2E test**, 1 ks, **800 Kč**,
   - poznámka **„E2E test objednávky – prosím neexpedovat“** (testovací objednávku pak v PREMIERu zrušte).
3. Ve **Správě → PREMIER** se má změnit:
   - **Poslední stažení PREMIERem** → datum a čas stažení,
   - **Čeká na předání** → **0 objednávek**.
4. Zkontrolujte **ceny a množství** (800 Kč, 1 ks). Pokud by byly 1000× větší nebo nulové, PREMIER čte
   desetinnou tečku jinak — dejte vědět, upraví se to na webu.

Od teď si PREMIER každou novou objednávku z webu stáhne sám při každém přenosu.

---

## Krok 4 — Přiřazení skladových karet (doporučené)

Bez čísla skladové karty se položka založí jen jako **text** (import projde, ale bez vazby na sklad).

1. Ve **Správě → PREMIER → Skladové karty (SCISLO)** jsou naše kódy sestav (např. `B1-21-S-BL`,
   `N1-11-S-BL`). Kódy z nových objednávek se objevují samy.
2. Ke každému kódu dopište **číslo skladové karty** z PREMIERu a **MJ** (ks / m / sada).
   Ukládá se samo po opuštění pole.
3. Další kódy přidáte formulářem pod tabulkou. Smazáním čísla karty se přiřazení zruší.

Co kód znamená: `model-provedení-montáž-barva`, např. `B1-21-S-BL` = B1 Basso, dvojkolejnička rovná,
strop, bílá. Délka se do kódu karty nepočítá — posílá se zvlášť (v metrech).

---

## Co se do PREMIERu posílá

| Údaj v PREMIERu | Z webu |
|---|---|
| Objednávka odběratele (OBJEDNAVKA) | `WEB-<číslo>` |
| Datum a čas pořízení | kdy klient objednávku odeslal |
| Odběratel, IČ, vyřizuje, telefon, e-mail | údaje klienta ze Správy → Klienti |
| Poznámka | poznámka k objednávce |
| Text položky | model · barva · montáž · rozměr · poznámka k položce (např. „pokoj 306“) |
| Text #2 | náš celý kód vč. délky, např. `B1-21-S-BL-300` |
| Číslo skladové karty | ze Správy → PREMIER → Skladové karty |
| Množství, MJ | počet kusů, MJ z přiřazení karty (jinak ks) |
| Cena / MJ, Cena | podle ceníku klienta (u „ceny na dotaz“ prázdné) |
| Další údaj #1 | délka kolejnice v metrech |
| Další text #1 / #2 | poznámka k položce (max. 24 znaků) / náš kód bez délky |

Zrušené objednávky se neposílají.

---

## Když něco nejde

| Problém | Řešení |
|---|---|
| PREMIER hlásí chybu přístupu / „Přístup odepřen“ | Klíč byl změněn. Zkopírujte znovu adresu ze Správy → PREMIER. |
| Nic nepřišlo | Ve Správě → PREMIER zkontrolujte **Čeká na předání**. Je-li 0, PREMIER už vše stáhl. |
| Potřebuji objednávku poslat znovu | Správa → Objednávky → zaškrtnout **i už předané** → **Stáhnout CSV pro PREMIER** a naimportovat ručně. |
| Rozsypaná diakritika | V PREMIERu musí být **UTF-8**. Soubor neotevírat a neukládat v Excelu. |
| Špatné datum | V PREMIERu musí být **DD.MM.RRRR**. |
| Ceny 1000× větší / nulové | PREMIER čte desetinnou tečku jinak — nahlásit, upraví se na webu. |
| Partner se založil dvakrát | Zkontrolovat slučování partnerů (**dle názvu, IČ nebo e-mailu**) a název / IČ klienta ve Správě → Klienti. |
| Položka bez vazby na sklad | Doplnit číslo karty ve Správě → PREMIER → Skladové karty. |

---

## Ruční import (záloha)

Kdykoli lze soubor stáhnout i ručně: **Správa → Objednávky → Stáhnout CSV pro PREMIER**
(„označit jako předané“ zaškrtněte, pokud ho importujete místo automatického stažení — jinak by ho PREMIER
stáhl ještě jednou).
