# Datový slovník

Veřejný vstup frontendu je UTF-8 JSON `public/data/dashboard.json`. Před použitím jednotlivých záznamů se vždy posuzuje jejich typ, platnost, stáří a úplnost.

## Dokument

| Pole | Význam |
|---|---|
| `generated_at` | UTC okamžik vytvoření výsledného JSON; není automaticky časem získání každého zdroje |
| `schema_version` | Verze veřejného formátu, nyní `1` |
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
| `coverage.temperature_hours` | Počet dostupných hodinových teplot tohoto dne |
| `coverage.night_expected_hours` | Počet hodin v nočním intervalu |
| `coverage.night_hours` | Počet dostupných teplot v nočním intervalu |
| `coverage.day_expected_hours`, `coverage.day_hours` | Očekávané a doložené hodinové teploty v denním intervalu |
| `coverage.precipitation_hours` | Pokrytí platnými hodinovými srážkovými úhrny |
| `coverage.complete` | Úplnost hodinové teploty kalendářního dne a navazující noci; úplnost srážek se posuzuje samostatně |

Výchozí prahy jsou 0 °C a +5 °C; porovnání je striktní (`teplota < práh`). Teplota přesně 0 °C se nezapočítá do hodin pod nulou. Chybějící hodina přerušuje prokázanou souvislou řadu mrazu. Denní extrémy vypočtené z hodinových okamžiků nejsou totéž jako extrémy kontinuálního měření maximálním / minimálním teploměrem.

Denní řádky se vytvářejí odděleně podle dvojice `date` a `kind`. Dnešní měřená část a předpovídaná část se nikdy neslijí do jednoho zdánlivě kompletního měřeného dne.

Datová vrstva může uchovat částečný součet srážek spolu s `coverage.precipitation_hours`. Frontend i CSV zobrazí denní úhrn pouze při pokrytí všech očekávaných hodin; jinak je hodnota prázdná. Úplná teplotní řada sama o sobě neznamená úplný srážkový úhrn.

## Budoucí hodnocení přesnosti

Klíčem porovnání je zdroj a model, místo / referenční stanice, čas platnosti, čas vydání nebo získání a typ veličiny. Předpovědi s předstihem 1, 3, 5, 7 či 10 dnů se musí vybírat z archivu podle skutečného času běhu; aktuální předpověď tento údaj nenahrazuje. Záporné, neznámé nebo prostorově nesrovnatelné předstihy se nehodnotí.

Při opakovaném sběru přecházejí dříve získané předpovědi s již minulým časem platnosti do typu `archived_forecast` a mohou se zobrazit v historii. Musí přitom platit `acquired_at <= time`: dodatečně získaná hodnota pro minulost se nesmí vydávat za tehdy dostupnou předpověď. Úplné jednotlivé běhy se dále uchovávají v komprimovaném archivu. První spuštění nemá zpětně vytvořenou forecast historii.

MAE je průměr absolutních rozdílů na společných platných okamžicích. Maximální odchylka je maximum těchto absolutních rozdílů. Každé takové vyhodnocení musí uvést počet porovnaných hodnot a nesmí spojovat chybějící záznamy nebo zaměnit modelový odhad za referenční měření.
