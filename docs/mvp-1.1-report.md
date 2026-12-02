# Čilec Weather Dashboard – závěrečný report MVP 1.1

Předání 2. 12. 2026. Aplikace běží na **http://127.0.0.1:4321/**. Výslovná demonstrace: **http://127.0.0.1:4321/?demo=1**. Astro/Python/Chart.js architektura a vizuální identita byly zachovány. Nic nebylo publikováno, nevznikl vzdálený repozitář, nebyla objednána placená služba a větev se nesloučila do `main`.

## Stav A01–E03

„Splněno“ označuje implementaci a uvedené automatické ověření. Neznamená neprovedené vizuální schválení; to je oddělené v C03, D03 a E02.

| ID | Stav | Implementace / ověření |
|---|---|---|
| A01 | Splněno | Plný forecast archivován před filtrováním, create-only zápis, zdroj/model/vydání/získání/hash, deduplikace a test proti přepsání cache. |
| A02 | Splněno | Události přes půlnoc a více dnů, délka/minimum/průměr/zdroj/typ, mezery a nepotvrzené hranice, probíhání a DST. Denní počty zachovány. |
| A03 | Splněno | ČHMÚ detail po 10 min, hodinový pohled zvlášť, nativní extrémy i trvání, detail dne a regresní pokles mezi hodinami. |
| A04 | Splněno | Konfigurovatelná čerstvost získání/vydání/posledního měření, oddělené zpracování a úplnost. Zastaralé předpovědi se neúčastní neoznačeného souhrnu. |
| B01 | Splněno | Nejméně 365 dnů v konfiguraci, oddělený forecast i referenční archiv, gzip, deduplikace, krátký frontend a odhad růstu. |
| B02 | Splněno | Hodinový medián/min/max/rozpětí/počet rodin, deduplikace MET/IFS, horizonty a stáří; medián úplných modelových extrémů oddělen od hodinové křivky. |
| B03 | Splněno | Pět blízkých stanic z oficiálních metadat a vzorků. Poděbrady zachovány; Semčice připraveny jako volitelný samostatný zdroj. |
| C01 | Splněno | Sedmidenní panel, společná stupnice a prahy, teploty, doby chladu, celá událost mrazu, srážky a výběr detailu dne. Vizuální/interakční QA otevřená. |
| C02 | Splněno | Seznam událostí se zdrojem, časem a kvalitou, filtr typu a vypínatelné značky v grafu; noční podbarvení zachováno. Vizuální QA otevřená. |
| C03 | Částečně splněno | Kompaktní mobilní karty a rozbalení, navigace, menší mezery a lokální posouvání. Pět šířek nebylo možné vizuálně ověřit. |
| C04 | Splněno | Výslovné izolované demo, žádný fallback ani míšení, označení HTML/CSV/tisku, samostatný demo export a produkční guard. |
| D01 | Splněno | Kontrola licencí/API/producentů/atribuce/cache/limitů s oficiálními odkazy a datem. Způsobilost konkrétního komerčního nasazení zůstává otevřená. |
| D02 | Částečně splněno | Workflow upraven a lokálně simulován. Přesná obnova, lease, archiv před buildem, výpadky a demo bariéra. Skutečný GitHub běh není ověřen. |
| D03 | Částečně splněno | CSV a oba HTML exporty testovány. Tisk má metodiku, časy, úplnost, opakované hlavičky, landscape A4 a demo označení. Náhled tisku neproveden. |
| E01 | Splněno | 51 Python a 33 JS testů, Astro check bez chyb, root i Pages build úspěšné. Původní testy zachovány. |
| E02 | Nesplněno – nástrojové omezení | Bez browser hostu a načitelného okna Chrome neproběhly skutečné vizuální/interakční testy. Nejsou prezentovány jako úspěšné. |
| E03 | Splněno | Aktualizovány README, pravidla, architektura, slovník, poskytovatelé, stanice, provoz, retence, metodiky, ADR, testy a omezení; verze 1.1.0. |

## Implementace a rozhodnutí

Kontrakt má verzi 2. Nativní měření, hodinové srovnání a denní agregace jsou oddělené. Forecasty jsou neměnné; reference mohou přijmout opravu poskytovatele. Veřejný JSON nestahuje roční archiv. Čas vydání se neodhaduje z času stažení. Mrazivé události pracují s diskrétními intervaly a netvrdí přesný průsečík prahu.

Konsenzus je nevažovaný odvozený pohled: stejné rodiny počítá jednou, vyřazuje zastaralé zdroje, nevymýšlí horizonty a rozpětí ukazuje od dvou rodin. Denní statistiky jsou mediány úplných modelových statistik; události a spojnicová křivka jsou z hodinového mediánu. Váhy podle historické přesnosti nejsou použity.

Rozhodnutí: [ADR 0004 – data a archiv](adr/0004-native-resolution-and-immutable-archive.md), [ADR 0005 – produkční workflow](adr/0005-production-workflow-guards.md), [ADR 0006 – konsenzus a demo](adr/0006-consensus-and-isolated-demo.md). Výpočty popisují [metodika dat](methodology-data.md) a [konsenzus](consensus.md).

## Testy, živá data a exporty

Výchozí stav měl 29 Python a 11 JS testů; dva navíc oproti zadání už zajišťovaly HTML export. Výsledek je **84 úspěšných testů**, tedy 22 nových Python a 22 nových JS případů. Astro check vykázal 0 chyb, varování a doporučení. Build prošel pro `/` i `/cilec-weather-dashboard/`; příprava produkčního artefaktu odstranila `dist/demo` a zachovala skutečný JSON.

Sběr obsahuje sedm skutečných zdrojů se stavem adaptéru `ok`: ČHMÚ, ERA5, ALADIN, MET Norway, IFS, ICON a GFS. ČHMÚ má **374 hodinových vzorků a 2 245 nativních záznamů** při předání. Neúplný dnešek, zpoždění reanalýzy a konce horizontů zůstávají označené; `ok` neznamená úplný den.

- `cilec-weather-dashboard.html`: skutečná data, přibližně **1,8 MB**, poslední zpracování **2. 12. 2026 v 15:55 Europe/Prague**. Získání zdrojů může být starší a je uvedeno samostatně.
- `cilec-weather-dashboard-demo.html`: výslovně označené fiktivní scénáře, přibližně **1,7 MB**; nejde o data uvedených producentů.

Oba soubory obsahují grafy, CSS, JS, ikonu a JSON; nemají externí závislost na načítání assetů. Časový rozsah se při pozdějším otevření neposouvá. Odkazy na dokumentace jsou pouze na vyžádání. Automatická kontrola zahrnuje syntaxi vložených skriptů, shodu dat a označení režimů; není to kontrola vykresleného vzhledu.

## Vizuální ověření a otevřená QA

Browser access host je nedostupný. Nativní Chrome byl minimalizovaný a dostupné metody jej neobnovily ani nezpřístupnily stav. Dřívější Opera měla omezení ověření URL. Nebyl použit jiný způsob k obcházení omezení.

Neověřeny jsou šířky **390, 768, 1280, 1440 a 1920 px**, skutečné světlé/tmavé vykreslení, kliknutí a dotyk, zoom/pan, konzole a náhled tisku. Úplná matice a ruční postup jsou v [testování](testing.md). Před produkčním schválením je tato část nutná.

## Poskytovatelé, licence a stanice

[Kontrola poskytovatelů](providers.md) rozlišuje producenta dat, model a API. Ověřeno 2. 12. 2026: otevřená data vyžadují atribuci; modely a ERA5 mají vlastní původ; bezplatný přístup Open-Meteo je nekomerční i tehdy, když samotná data dovolují redistribuci. Použití pro stavební podnikání nelze automaticky prohlásit za bezplatné oprávněné užití.

MET vyžaduje skutečnou identifikaci aplikace a aktuální podmínky má před provozem přijmout oprávněná lidská osoba. Lokální User-Agent není smyšlený kontakt; workflow umí reálnou URL repozitáře / proměnnou. Cache respektuje TTL, Expires, Last-Modified, 304 a gzip. Žádné předplatné nebo databáze nebyly vytvořeny.

[Analýza stanic](stations.md) doporučuje zachovat Poděbrady 13,9 km / 189 m a doplnit volitelně Semčice 16,5 km / 234 m. Dva kontrolované minulé dny měly úplné desetiminutové vzorky relevantních prvků; nejde o dlouhodobý audit. Stanice se neprůměrují do údajného měření pro Čilec. Expozice čidel není v metadatech dostatečná pro mechanickou teplotní korekci.

## Objem a náklady

Retence je nejméně 365 dnů. Jedna aktuální gzip sada pěti forecastů má 7 135 B. Čtyři různé sady denně znamenají **0,82 / 4,90 / 9,93 MiB** za 30 / 180 / 365 dnů; konzervativní hodinový scénář **4,90 / 29,40 / 59,61 MiB**. S referencemi plánujeme **15–80 MiB ročního dosažitelného stavu**, rezervu 100–200 MiB. Není to roční měření. [Výpočet a kompromisy](retention.md)

Root snapshot nezaručuje okamžitý GitHub garbage collection. Rostou i checkout přenosy a provozní objekty. Sledujte velikost, dobu běhu a zálohu; při překročení rozpočtu oddělte dlouhodobé měsíční zálohy po samostatném rozhodnutí. Tato iterace retenci nezkracuje.

Hodinová automatizace znamená asi 720 běhů za 30 dnů. Odhad 2–4 účtovaných minut na běh znamená **1 440–2 880 minut měsíčně**; cloudový čas nebyl měřen. Standardní veřejné GitHub runnery mohou být bezplatné, soukromý tarif a úložiště mají limity. Nulové náklady nejsou garantovány pro komerční Open-Meteo ani každý GitHub tarif. Oficiální odkazy a cenový příklad jsou v [review workflow](workflow-review.md).

## GitHub Actions

Zachován cron `17 * * * *`, ruční trigger, společná concurrency a root snapshot `weather-data` s lease. Přesná obnova nevrací soubory vyřazené retencí. Validovaný meteorologický stav se uloží před frontendovým buildem; chyba buildu nepublikuje ani neztratí forecasty. Demo, smíšený režim a úplný výpadek blokují publikaci a ponechají poslední funkční verzi.

Lokální simulace ověřila idempotenci, archiv při chybě frontendu, přesnou obnovu a odmítnutí starého lease. YAML a 10 shellových bloků byly syntakticky ověřeny. Bez vzdáleného repozitáře nejsou ověřeny tokeny, branch protections, budget, garbage collection ani Pages deploy. Brána `ENABLE_PAGES_DEPLOY` zůstává vypnutá.

## Git a další postup

`main` zůstává na `496c6a1`. Větev `feature/mvp-1.1` obsahuje logické změny:

1. `01c8d98` – neměnný archiv, nativní data, souvislý mráz, čerstvost a roční reference.
2. `ffaf4b5` – konsenzus, parita výpočtů a izolovaná demonstrace.
3. `990c9c9` – sedmidenní přehled, mobilní rozhraní, události a exporty 1.1.
4. `ffb4d25` – produkční guard, workflow, podmínky a stanice.
5. Závěrečný dokumentační commit – aktualizovaná architektura, slovník, testy a tento report; přesný SHA vrací `git log`.

Před produkčním rozhodnutím: dokončit vizuální a tiskovou QA, nezávislé architektonické/code review, vyjasnit licence a kontakt MET, ověřit zálohu/objem a teprve samostatně schválit sloučení. Po případném vytvoření vzdáleného repozitáře začít ručním Actions během s vypnutým deploy, zkontrolovat `weather-data`, spotřebu a až následně rozhodnout o Pages. Vážený konsenzus a statistiky podle předstihu zůstávají budoucí analýzou dostatečně dlouhého ověřeného archivu; dnešní MAE není takovou validací.
