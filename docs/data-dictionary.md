# Datový slovník

Veřejný vstup frontendu je UTF-8 JSON `public/data/dashboard.json`. Před použitím jednotlivých záznamů se vždy posuzuje jejich typ, platnost, stáří a úplnost.

## Dokument

| Pole | Význam |
|---|---|
| `generated_at` | UTC okamžik vytvoření výsledného JSON; není automaticky časem získání každého zdroje |
| `schema_version` | Verze veřejného formátu, nyní `2` |
| `timezone` | IANA pásmo pro zobrazení a agregace, `Europe/Prague` |
| `location` | Název obce a veřejné souřadnice modelového bodu; ne adresa parcely |
| `settings` | Hranice denního a nočního období a teplotní prahy |
| `sources` | Samostatné zdroje / modely se stavem, hodinovými záznamy a denními agregacemi |
| `period` | Místní datum začátku, dneška a konce výchozího období |
| `methodology` | Stručné metodické vysvětlení původu a časového zpracování |

## Zdroj

| Pole | Význam |
|---|---|
| `id` | Stabilní identifikátor zdroje nebo modelu |
| `name`, `provider`, `model` | Uživatelský název, poskytovatel a model / stanice |
| `color` | Konzistentní barva zdroje v grafech |
| `status`, `error` | `ok`, `stale` nebo `unavailable` a případná chyba posledního pokusu; chyba není nulová teplota |
| `last_success` | Poslední úspěšné získání daného zdroje |
| `attribution`, `url` | Uvedení původu a odkaz na poskytovatele |
| `station` | Pokud je relevantní: název, souřadnice, nadmořská výška a vzdálenost stanice od obce |
| `records` | Časová řada normalizovaných údajů |
| `daily` | Denní agregace vypočtené ze záznamů téhož zdroje a typu |
| `reference_errors` | Počet společných vzorků `samples`, `mae` a `maximum_error` vůči měření ČHMÚ, pokud existují srovnatelná data |

## Záznam časové řady

| Pole | Jednotka / význam |
|---|---|
| `time` | ISO 8601 UTC okamžik platnosti |
| `interval_hours` | Časový krok dostupných teplotních bodů; implicitně 1 h, řídký 6h bod se nezapočítává jako šest doložených hodin |
| `temperature` | Teplota vzduchu v °C; `null`, pokud není dostupná |
| `precipitation` | Dostupný srážkový úhrn v mm; význam intervalu určuje adaptér |
| `precipitation_interval_hours` | Délka nepřekrývajícího se srážkového intervalu v hodinách, pokud se uvádí |
| `soil_temperature` | Dostupná modelová nebo měřená teplota půdy v °C |
| `soil_depth` | Hloubka či interval hloubek související s teplotou půdy |
| `kind` | `observation`, `reanalysis`, `forecast` nebo `archived_forecast` |
| `acquired_at` | UTC okamžik získání údaje |
| `issued_at` | Skutečný čas vydání / aktualizace běhu, pokud jej rozhraní zveřejňuje; jinak `null` |
| `quality`, `quality_codes` | Text kvality a dostupné původní příznaky zdroje; u ČHMÚ se rozlišuje ověřená a dosud neověřená operativní hodnota |

`observation` označuje přímé měření meteorologické stanice. `reanalysis` označuje historický modelový odhad. `forecast` je předpověď. `archived_forecast` je v minulosti uložená předpověď a nesmí se změnit na měření pouze proto, že čas její platnosti už uplynul.

MET Norway poskytuje nejprve hodinové a později řidší šestihodinové teplotní body. Ty se zachovávají v původním kroku bez interpolace; nelze z nich tvrdit přesný počet hodin pod teplotním prahem. Srážky se načítají pouze z nepřekrývajících se `next_1_hours` intervalů, řidší interval bez hodinového úhrnu zůstává `null`. ČHMÚ desetiminutové teploty se pro společnou hodinovou řadu vzorkují v přesné UTC hodině; nejde o desetiminutové extrémy.

Čas vydání MET Norway vychází z výslovného `properties.meta.updated_at`. U Open-Meteo, jehož odpověď přesný čas vydání neuvádí, zůstává `issued_at=null`; okamžik stažení se ukládá do samostatného `acquired_at`.

Srážkový záznam reprezentuje interval začínající v `time`. U ČHMÚ vzniká pouze ze šesti dostupných desetiminutových úhrnů `SRA10M`; neúplná šestice není úplným hodinovým úhrnem. Open-Meteo úhrny předchozí hodiny se posunují na začátek příslušného intervalu. MET Norway `next_1_hours` už označuje následující interval. Toto sjednocení je důležité při přiřazení srážek ke kalendářním dnům.

ČHMÚ operativní teploty s `QUALITY=0` jsou přijímány jako kvalitní a `QUALITY=5` jako dosud neověřené / neznámé kvality, s uchováním původního kódu. Kódy 1–4 se odmítají. U srážek se přijímá i zdokumentovaný příznak `FLAG=Z` záložního srážkoměru.

## Denní agregace

| Pole | Význam |
|---|---|
| `date` | Místní datum `YYYY-MM-DD` |
| `kind` | Typ agregovaných údajů |
| `maximum`, `minimum` | Maximum / minimum za celý místní kalendářní den |
| `day_max`, `day_min` | Maximum / minimum v konfigurovaném denním období |
| `night_min` | Minimum od začátku noci tohoto data do začátku denního období následujícího dne |
| `mean` | Aritmetický průměr dostupných teplotních bodů; řídká data nemají význam úplného hodinového průměru |
| `frost_hours` | Počet dostupných hodin pod konfigurovaným prahem mrazu |
| `cold_hours` | Počet dostupných hodin pod druhým teplotním prahem |
| `longest_frost_hours` | Nejdelší souvislý úsek doložených hodin pod prahem mrazu v rámci dne |
| `precipitation` | Součet platných nepřekrývajících se hodinových srážkových úhrnů |
| `soil_temperature`, `soil_depth` | Dostupná agregace teploty půdy a její hloubka |
| `coverage.expected_hours` | Počet skutečných UTC hodin v místním kalendářním dni |
| `coverage.temperature_hours` | Doložené trvání teploty v hodinách; z 10minutových vzorků i zlomkové |
| `coverage.night_expected_hours` | Počet hodin v nočním intervalu |
| `coverage.night_hours` | Doložené trvání teploty noci v hodinách; může být zlomkové |
| `coverage.day_expected_hours`, `coverage.day_hours` | Očekávané a doložené trvání v denním intervalu, v hodinách |
| `coverage.precipitation_hours` | Pokrytí platnými hodinovými srážkovými úhrny |
| `coverage.complete` | Úplnost nativní teplotní řady kalendářního dne a navazující noci; úplnost srážek se posuzuje samostatně |

Výchozí prahy jsou 0 °C a +5 °C; porovnání je striktní (`teplota < práh`). Teplota přesně 0 °C se nezapočítá do hodin pod nulou. Chybějící hodina přerušuje prokázanou souvislou řadu mrazu. Denní extrémy vypočtené z diskrétních nativních vzorků nejsou totéž jako extrémy kontinuálního měření maximálním / minimálním teploměrem.

Denní řádky se vytvářejí odděleně podle dvojice `date` a `kind`. Dnešní měřená část a předpovídaná část se nikdy neslijí do jednoho zdánlivě kompletního měřeného dne.

Datová vrstva může uchovat částečný součet srážek spolu s `coverage.precipitation_hours`. Frontend i CSV zobrazí denní úhrn pouze při pokrytí všech očekávaných hodin; jinak je hodnota prázdná. Úplná teplotní řada sama o sobě neznamená úplný srážkový úhrn.

## Budoucí hodnocení přesnosti

Klíčem porovnání je zdroj a model, místo / referenční stanice, čas platnosti, čas vydání nebo získání a typ veličiny. Předpovědi s předstihem 1, 3, 5, 7 či 10 dnů se musí vybírat z archivu podle skutečného času běhu; aktuální předpověď tento údaj nenahrazuje. Záporné, neznámé nebo prostorově nesrovnatelné předstihy se nehodnotí.

Při opakovaném sběru přecházejí dříve získané předpovědi s již minulým časem platnosti do typu `archived_forecast` a mohou se zobrazit v historii. Musí přitom platit `acquired_at <= time`: dodatečně získaná hodnota pro minulost se nesmí vydávat za tehdy dostupnou předpověď. Úplné jednotlivé běhy se dále uchovávají v komprimovaném archivu. První spuštění nemá zpětně vytvořenou forecast historii.

MAE je průměr absolutních rozdílů na společných platných okamžicích. Maximální odchylka je maximum těchto absolutních rozdílů. Každé takové vyhodnocení musí uvést počet porovnaných hodnot a nesmí spojovat chybějící záznamy nebo zaměnit modelový odhad za referenční měření.

## Pole kontraktu 2 a MVP 1.1

| Pole | Význam |
|---|---|
| `version`, `mode` | Verze aplikace 1.1.0 a výslovný režim `production` / `demo`; stejný režim musí mít všechny zdroje |
| `sources[].detail_records` | Původní dostupná nativní řada; u ČHMÚ desetiminutová, samostatná od hodinového `records` |
| `sources[].model_family` | Rodina pro deduplikaci konsenzu; MET a explicitní IFS sdílejí `ecmwf_ifs` |
| `sources[].processed_at`, `last_checked_at` | Čas zpracování / pokusu, nikoli nová akvizice dat |
| `sources[].health` | Stav, čerstvost, limity, dostupnost a úplnost zdroje |
| `health.age_hours`, `acquisition_age_hours` | Věk relevantního vydání/měření a samostatně věk skutečného získání |
| `health.last_observation_at`, `issued_at`, `latest_valid_at` | Poslední nativní měření, dostupný čas vydání běhu a nejzazší platnost zdrojové řady |
| `health.state` | `current`, `stale`, `incomplete`, `unavailable`; zachované `status` nadále popisuje úspěch adaptéru |
| `coverage.temperature_samples`, `day_samples`, `night_samples` | Počty dostupných nativních vzorků, oddělené od trvání v hodinách |
| `coverage.resolution_minutes` | Nejjemnější dostupný krok daného denního souboru |
| `sources[].frost_events` | Samostatné souvislé události přes kalendářní hranice |
| `frost_events[].start`, `end`, `duration_hours` | Vzorkové časové meze a doložená délka; ne interpolované průsečíky |
| `frost_events[].minimum`, `mean`, `sample_count`, `resolution_minutes` | Popis dostupné teploty a rozlišení události |
| `frost_events[].kind`, `source_id`, `threshold` | Typ, zdroj a použitý práh |
| `frost_events[].ongoing`, `status`, `coverage` | Probíhání; stav `completed/ongoing/forecast/unconfirmed`; potvrzení hranic a mezery |
| `consensus.records[].median`, `minimum`, `maximum`, `spread`, `model_count`, `members` | Odvozená hodinová statistika a původ členů; rozpětí je null při méně než dvou rodinách |
| `consensus.daily[].metric_ranges`, `metric_counts` | Medián a rozpětí úplných jednotlivých modelových statistik; jiný počet členů pro různé veličiny |

Přesná metodika je v [popisu nativních dat](methodology-data.md) a [konsenzu](consensus.md). Frontendový konsenzus je odvozený pohled; roční archiv zůstává u původních zdrojů. Jeho hourly události nejsou totéž co medián událostí všech modelů.
