# Ověření MVP 1.1

Datum: 2. 12. 2026. Větev `feature/mvp-1.1`, původní `main` zachován. Testovací syntetické scénáře nejsou zdrojem produkčních hodnot.

## Výsledky

| Kontrola | Výsledek |
|---|---|
| Výchozí Python / JavaScript | 29 / 11 testů prošlo; dva JS testy navíc oproti zadání již pokrývaly HTML export |
| MVP 1.1 Python | **51 testů prošlo** |
| MVP 1.1 JavaScript | **33 testů prošlo** |
| Astro check | 0 chyb, 0 varování, 0 doporučení |
| Produkční build | Úspěšný pro kořen i `/cilec-weather-dashboard/` |
| Produkční guard | Skutečná data přijata; demo, smíšený režim, všechny výpadky a všechny zastaralé zdroje odmítnuty |
| Produkční artefakt | `dist/demo` odstraněno po validaci; produkční JSON zachován |
| Offline HTML | Obě verze sestaveny; validní syntaxe vloženého JS, data odpovídají zdrojovému JSON |
| HTTP smoke | Dashboard, JSON a čtyři klientské skripty vrátily 200; pět grafových pláten |
| GitHub runner / Pages deploy | Nespouštěno, není vzdálený repozitář a publikace zůstává vypnutá |

Vite vypisuje upozornění na nevyužité importy v závislosti Astro `remotePattern.js`; build dokončí úspěšně. Nejde o chybu aplikace ani o výsledek vizuálního ověření.

## Pokryté regrese

Python ověřuje neměnnost plného snímku po zpracování zkrácené cache, identitu modelů a vydání, deduplikaci obsahu, výpadek bez falešné předpovědi, 365denní retenci, oddělené reference a opravy měření. Dále desetiminutový pokles mezi hodinami, srážkové intervaly, mráz přes půlnoc a více dnů, mezery a null, probíhání, řídké šestihodinové body, DST a samostatné stáří vydání/měření.

JavaScript ověřuje medián a rozsah, jednu rodinu přes dva poskytovatele, chybějící a zastaralé modely, starý běh při čerstvém stažení, neúplnou noc, různé horizonty a rozdíl mezi mediánem modelových extrémů a extrémem hodinového mediánu. Sedmidenní datový model má sedm datovaných položek a zachovává nedostupné hodnoty. Agregace a mrazivé události všech skutečných zdrojů odpovídají nezávislým výsledkům Pythonu. Testy dále kontrolují zákaz smíchání režimů, označení CSV, bezpečné JSON, demo označení HTML i bez JavaScriptu a odmítnutí chybného režimu exportu.

## Reprodukce

```powershell
.\.tools\python\python.exe -m unittest discover -s collector/tests -v
npm.cmd test
npm.cmd run check
npm.cmd run export:html
node scripts/standalone.mjs --demo
node scripts/validate-production.mjs public/data/dashboard.json
node scripts/smoke.mjs
```

V čistém klonu použijte standardní `.venv` podle README. Druhý export vyžaduje izolovaný `public/demo/dashboard.json`; vytvoří jej výslovný `npm.cmd run demo:generate`. Plný `npm.cmd run export:html:demo` provede generování, build a demo export.

YAML a shellové bloky workflow prošly lokální syntaktickou kontrolou. Lokální Git simulace ověřila serializovanou datovou větev, idempotenci, zachování archivu při chybě frontendu a odmítnutí starého lease; podrobnosti jsou v [review workflow](workflow-review.md).

## Neprovedená vizuální a interakční QA

Browserové ověření zjistilo **nedostupný browser access host**. Chrome s dřívějším přehledem je minimalizovaný; dostupná nativní metoda ani spuštění aplikace jej neobnovily a stav nešel načíst. Dřívější Opera skončila na neověřitelné URL. Jiná automatizace ani obcházení tohoto omezení se nepoužily.

| Šířka | Vzhled / přetékání | Světlý a tmavý režim | Dotyk / kliknutí |
|---|---|---|---|
| 390 px | neprovedeno | neprovedeno | neprovedeno |
| 768 px | neprovedeno | neprovedeno | neprovedeno |
| 1280 px | neprovedeno | neprovedeno | neprovedeno |
| 1440 px | neprovedeno | neprovedeno | neprovedeno |
| 1920 px | neprovedeno | neprovedeno | neprovedeno |

Neprovedeny zůstávají screenshoty vykreslených grafů, kliknutí mezi sedmidenním panelem a detailem, zoom/pan, stažení CSV kliknutím, konzole a vizuální náhled tisku. Kontrola typů, HTTP a čistých výpočtů tyto výsledky nenahrazuje.

Ruční review má ověřit sedm řádků a společnou stupnici, přepínání konsenzu/modelu, desetiminutový detail, vypnutí mrazivých značek při zachování nočního podbarvení, soulad prahů a exportu, sbalený mobilní souhrn, vlastní posouvání grafu/tabulky a úplný výtisk s metodikou a režimem. Před nasazením zůstává tato kontrola otevřená.

## Dodatečné B03/C05

Prošlo 37 JS testů a 51 Python testů, Astro check bez chyb. Přidán průměr odlišný od mediánu, deduplikace, prázdné předpovědi, validace/serializace filtrů a invariant historických exportních řádků. Vizuální ověření zůstává v rozsahu výše popsaného omezení; není tvrzeno, že proběhlo. Nové exporty vznikají ze stejného zdrojového dashboardu jako lokální aplikace.
