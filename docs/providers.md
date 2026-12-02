# Meteorologické zdroje a jejich omezení

Ověřeno znovu pro MVP 1.1 **2. prosince 2026** proti oficiálním dokumentacím a živým rozhraním ČHMÚ. Dostupnost se může měnit; skutečný čas získání a stav každého zdroje jsou součástí `public/data/dashboard.json`. Dashboard používá veřejný bod obce Čilec přibližně **50.2194° N, 14.9816° E, 196 m n. m.**, nikoli parcelu. Výšku obce uvádí [Regionální informační servis](https://www.risy.cz/cs/vyhledavace/uzemi/599671-cilec.print). Doplňková stanice a kontrola vzorků jsou popsány v [analýze stanic](stations.md).

## Volba referenční stanice ČHMÚ

Referencí je **Poděbrady, H3PODE01**, WIGOS **0-203-0-11617**. Oficiální souřadnice stanice jsou 50.140503° N, 15.133554° E; výška 189 m n. m. Vzdálenost od zvoleného bodu Čilce je **13,9 km vzdušnou čarou**, výškový rozdíl −7 m. Jde o výpočet Haversinovou formulí z veřejných metadat, nikoli vzdálenost od staveniště.

Výběr byl ověřen spojením [seznamu stanic meta1](https://opendata.chmi.cz/meteorology/climate/now/metadata/) a seznamu měřených prvků meta2 podle WIGOS identifikátoru, filtrem teplotního prvku `T` a seřazením podle vzdálenosti. Metadata jsou každý den v souborech `meta1-YYYYMMDD.json` a `meta2-YYYYMMDD.json`.

| Kandidát | Vzdálenost | Výška | Výsledek ověření |
|---|---:|---:|---|
| Kostomlaty nad Labem, P2KOST01 | 4,4 km | 185 m | Bližší, ale v aktuálních otevřených datech pouze srážky; nevhodné pro teplotní referenci. |
| Poděbrady, H3PODE01 | 13,9 km | 189 m | Nejbližší stanice s dostupným prvkem T; vhodná výška a průběžná desetiminutová data. |
| Semčice, P2SEMC01 | 16,5 km | 234 m | Použitelná teploměrná alternativa, vyšší a vzdálenější. |
| Mrzky, P2MRZK01 | 23,1 km | 260 m | Větší vzdálenost i výškový rozdíl. |
| Brandýs nad Labem-St. B., P2BRAN01 | 23,1 km | 179 m | Použitelná alternativa v Polabí, ale vzdálenější. |
| Doksany, U1DOKS01 | 63,5 km | 158 m | Bohatší měření, zbytečně vzdálené pro zdejší teplotní referenci. |

Nymburk nebyl pod tímto názvem nalezen jako vhodná aktuální teploměrná stanice ve zkoumaných metadatech. Výběr nezaručuje totožné mikroklima: místní inverze, zastavění a podloží mohou způsobit rozdíly i při podobné výšce. Operativní data mohou být později opravena; nejde o znalecky ověřený klimatologický výstup.

## ČHMÚ — měření

Oficiální rozhraní je souborový JSON katalog, bez API klíče a bez scrapingu prezentačních stránek. [Popis formátu](https://opendata.chmi.cz/meteorology/climate/Klimatologicka_data_popis.pdf) vysvětluje UTC časy, prvky a strukturu dat.

- [Aktuální data](https://opendata.chmi.cz/meteorology/climate/now/data/): dnešní a několik posledních dnů, soubory se doplňují po hodinách.
- [Nedávná desetiminutová data](https://opendata.chmi.cz/meteorology/climate/recent/data/10min/): denní soubory umožňují naplnit čtrnáctidenní historii.
- [Nedávná hodinová data](https://opendata.chmi.cz/meteorology/climate/recent/data/1hour/): hodinové srážkové úhrny.
- [Dlouhodobý archiv](https://opendata.chmi.cz/meteorology/climate/historical/data/): další historická data pro případné rozšíření.

Ověřený vzor: `10m-0-203-0-11617-20261201.json`. Obálka obsahuje `data.data.header` a `data.data.values`; řádek má stanici, prvek, UTC čas, hodnotu, příznak a kvalitu. V Poděbradech je vzdušná teplota `T` ve výšce 2 m v **10m souboru**, nikoli v 1h souboru. `T05` je skutečné měření půdy v hloubce 5 cm. `SRA1H` je hodinový úhrn srážek; MVP odvozuje hodinový úhrn ze šesti úplných `SRA10M` intervalů a přiřazuje jej hodině začátku intervalu.

MVP 1.1 zachovává všechny dostupné desetiminutové hodnoty jako `detail_records`. Denní extrémy, délky mrazu a čas pod hranicemi vycházejí z tohoto nejjemnějšího dostupného rozlišení. Samostatné `records` v celou UTC hodinu slouží pro metodicky srovnatelné porovnání s modely; nezastupují původní naměřené extrémy. Detail dne může vykreslit desetiminutovou řadu. Ani desetiminutová série nedokládá přesný okamžik překročení hranice mezi dvěma vzorky.

[Číselník kvality meta4](https://opendata.chmi.cz/meteorology/climate/now/metadata/meta4-20261202.json) rozlišuje `0` kvalitní, `1` podezřelou, `2` nekvalitní, `3` odhadnutou, `4` chybějící a `5` hodnotu s neznámou kvalitou. Nejnovější operativní měření často mají kód `5`; jeho přijetí je výslovně označeno jako neověřená kvalita. Podezřelé, nekvalitní, odhadnuté a chybějící hodnoty se nepovažují za kvalitní přímé měření. Příznak `Z` u srážek znamená měření záložním srážkoměrem, nikoli automaticky chybějící hodnotu.

[ČHMÚ povoluje bezplatné užití otevřených dat pod CC BY 4.0](https://www.chmi.cz/o-chmu/produkty-a-sluzby/data-a-vyhodnoceni). Uvádí se ČHMÚ, odkaz na zdroj a licenci a informace o provedeném vzorkování/agregaci. Pro tento adresář nebyl nalezen číselný limit požadavků; to neznamená neomezené zatěžování. Cache a stahování pouze potřebné stanice omezují provoz.

## ČHMÚ — ALADIN

Předpověď je skutečně otevřená: [oficiální katalog ALADIN](https://opendata.chmi.cz/meteorology/weather/nwp_aladin/) obsahuje `CZ_1km` a `Lambert_2.3km`, běhy 00/06/12/18 UTC, komprimovaná pole GRIB. Přímý bodový JSON endpoint zde nebyl nalezen. Přímý dekodér GRIB není součástí MVP.

MVP používá stejný model přes [zdokumentované Open-Meteo CHMI API](https://open-meteo.com/en/docs/chmi-api), identifikátor `chmi_aladin_cz_1km`, hodinová teplota a srážky, **nejvýše 3 dny**, aktualizace modelu po 6 hodinách. Živý dotaz pro Čilec dne 2. 12. 2026 vrátil HTTP 200 a 72 hodinových bodů. Výsledek zůstává předpovědí ČHMÚ zprostředkovanou Open-Meteo. `chmi_aladin_seamless` může po třech dnech navazovat ECMWF; MVP proto žádá konkrétní doménu a krátký horizont. Delší ALADIN hodnoty se nedoplňují.

## MET Norway / Yr

[Locationforecast 2.0](https://api.met.no/weatherapi/locationforecast/2.0/documentation) poskytuje globální bodovou předpověď jako JSON. Dokumentace uvádí přibližně devět dnů; skutečný konec se řídí posledním vráceným bodem. Čtrnáctidenní pokrytí neposkytuje. Data přecházejí z hodinových na řidší, typicky šestihodinové kroky. Chybějící hodiny se nedopočítávají; denní extrémy jsou extrémy dostupných vzorků a neúplné dny se označují. Šestihodinový vzorek neopravňuje vykázat šest skutečných hodin mrazu.

Pro Česko jde podle [popisu modelu](https://docs.api.met.no/doc/locationforecast/datamodel.html) o ECMWF s místní výškovou úpravou. Není tedy nezávislým meteorologickým modelem vůči jiné křivce ECMWF. Aktualizuje se zhruba po šesti hodinách. Historické globální předpovědi pro Čilec Locationforecast neposkytuje; severský a arktický archiv THREDDS tuto mezeru neřeší. Budoucí porovnávání umožní vlastní archiv snímků získávaných od spuštění aplikace, vždy s původním typem předpovědi.

[Licence](https://docs.api.met.no/doc/License) je CC BY 4.0 / NLOD 2.0 s uvedením MET Norway. [Provozní podmínky](https://docs.api.met.no/doc/TermsOfService) vyžadují identifikující User-Agent; doporučuje se skutečný kontakt nebo projektový web, nikoli smyšlený údaj. Souřadnice mají nejvýše čtyři desetinná místa, respektují se cache hlavičky, `Last-Modified` a `If-Modified-Since`. Pro Česko se stejné dotazy neopakují častěji než po třech hodinách. API nemá placený tarif potřebný pro tento objem. Před provozem má odpovědná osoba přečíst aktuální podmínky poskytovatele.

## Open-Meteo — historie a modely

[Historical Weather API](https://open-meteo.com/en/docs/historical-weather-api) obsahuje hodinové reanalýzy ERA5 od roku 1940, ERA5-Land od roku 1950 a historické modelové výstupy ECMWF IFS od roku 2017. ERA5/ERA5-Land mají přibližně pětidenní zpoždění; nejnovější hodnoty nemusejí být dostupné. Ani reanalýza ani `past_days` z Forecast API nejsou přímá měření ČHMÚ. Půda ERA5 představuje vrstvu 0–7 cm, nelze ji zaměňovat s bodovým měřením ČHMÚ v 5 cm.

MVP používá pojmenované modely. Časy a dostupné body určují skutečný horizont; tabulka je maximální horizont uvedený dokumentací, nikoli příslib úplnosti každého běhu.

| Model / dokumentace | Pokrytí a horizont | Nativní časový krok / aktualizace |
|---|---|---|
| [ECMWF IFS](https://open-meteo.com/en/docs/ecmwf-api) | Globální, až 15 dnů | IFS 9 km: 1 h, později 3/6 h; běhy po 6 h. |
| [DWD ICON](https://open-meteo.com/en/docs/dwd-api) | Globální až 7,5 dne; ICON-EU 5 dnů; ICON-D2 48 h | Globální/EU po 78 h nativně 3 h; aktualizace 6/3 h. |
| [NOAA GFS](https://open-meteo.com/en/docs/gfs-api) | Globální, až 16 dnů | Po 120 h nativně 3 h; aktualizace po 6 h. |

Open-Meteo některé řidší kroky interpoluje na hodinový výstup. Takové hodinové hodnoty jsou modelovým odhadem, nikoli novým hodinovým měřením. Dlouhodobé minimum i počet hodin pod prahem se posuzují s touto výhradou. Graf sám nepřidává vyhlazování. Křivky různých modelů jsou metodicky odlišné, ale sdílejí část vstupních měření a mohou mít závislé chyby. Počet poskytovatelů proto není počtem nezávislých modelů a jejich rozpětí není intervalem spolehlivosti.

## Licence, limity a provozní náklady

[Data Open-Meteo jsou CC BY 4.0](https://open-meteo.com/en/licence): veřejné zobrazení a odvozené agregace vyžadují uvedení zdroje, licence a provedených změn. Licence dat se odlišuje od podmínek provozu API.

[Bezplatné Open-Meteo API](https://open-meteo.com/en/terms) je určeno pro nekomerční užití. [Ceník](https://open-meteo.com/en/pricing) uvádí limity 600 volání/min, 5 000/h, 10 000/den a 300 000/měsíc. Sběr pro jeden bod v hodinovém intervalu je hluboko pod těmito limity; vícemodelové a rozsáhlé dotazy se však mohou účtovat jako více volání. Místní MVP slouží k prototypování a uživatelské kontrole. **Nulové náklady Open-Meteo nelze slíbit při komerčním provozu pro stavební firmu či investiční podnikání.** Před takovým nasazením je třeba zvolit vhodný tarif, nebo přímé zdroje ČHMÚ/MET/DWD/NOAA/ECMWF a implementovat jejich formáty. Žádné předplatné se automaticky nezřizuje.

Přímá měření ČHMÚ a MET Norway nemají pro popsaný objem poplatek za API; archivace, automatizace a hosting mají vlastní limity. Konečný stav jednotlivých adaptérů a případné chyby jsou vždy uvedeny v JSON a na dashboardu, nikoli nahrazeny smyšlenými hodnotami.

## Kontrola licencí a redistribuce pro MVP 1.1

Datum kontroly: **2. 12. 2026**. Producent dat, konkrétní model a rozhraní nejsou totéž. Veřejné zobrazení na Pages, offline HTML, CSV i soukromý archiv musejí zachovat původ, licenci a informace o úpravách.

| Data / původní producent | API použité v MVP | Užití a archivace dat | Povinné uvedení původu |
|---|---|---|---|
| Měření ČHMÚ | Otevřený souborový katalog ČHMÚ | Bezplatná otevřená data, CC BY 4.0; kopírování, veřejné zobrazení a odvozené agregace s atribucí. | ČHMÚ, odkaz na zdroj a CC BY 4.0, popis výběru a agregace. |
| ALADIN / ČHMÚ | Open-Meteo CHMI API | Datová licence CC BY 4.0; bezplatnost přímých otevřených dat ČHMÚ neodstraňuje nekomerční omezení zprostředkujícího API. | ČHMÚ ALADIN a Open-Meteo, zdroj, licence, úpravy. |
| MET Norway / modelové podklady ECMWF | Locationforecast 2.0 | [CC BY 4.0 / NLOD 2.0](https://docs.api.met.no/doc/License), včetně dalšího šíření a archivace s atribucí; bez SLA. | MET Norway, odkaz a licence; služba nesmí působit jako oficiální Yr. |
| ERA5 / Copernicus C3S, ECMWF | Open-Meteo Archive API | [Licence Copernicus](https://xds.ecmwf.int/licences/licence-to-use-copernicus-products) umožňuje bezplatné užití, redistribuci a adaptace; nadále platí podmínky API Open-Meteo. | Copernicus Climate Change Service / ECMWF a Open-Meteo; uvést odvození a že EK/ECMWF neodpovídají za použití. |
| IFS / ECMWF | Open-Meteo ECMWF API | [ECMWF Open Data](https://www.ecmwf.int/en/forecasts/datasets/open-data) uvádí CC BY 4.0 a komerční redistribuci s atribucí; přístupové služby mohou mít vlastní cenu. | ECMWF a Open-Meteo, licence a změny. |
| ICON / DWD | Open-Meteo DWD API | [DWD pravidla otevřených geodat](https://www.naturgefahrenportal.de/en/copyright) uvádějí CC BY 4.0; [Open-Meteo](https://open-meteo.com/en/licence) uvádí původ DWD. API omezení zůstává samostatné. | Deutscher Wetterdienst a Open-Meteo, licence a provedené agregace. |
| GFS / NOAA NCEP | Open-Meteo GFS API | [NOAA/NWS](https://www.weather.gov/disclaimer) umožňuje zákonné užití vlastních dat bez poplatku; nesmí vznikat dojem oficiálního schválení. Zprostředkovaný výstup a API se řídí Open-Meteo podmínkami. | NOAA/NCEP GFS a Open-Meteo; upravené výsledky nevydávat za oficiální produkt NOAA. |

U ERA5 se zohledňuje [oficiální způsob citování](https://confluence.ecmwf.int/pages/viewpage.action?pageId=235634513). Při veřejném nasazení má být atribuce viditelná u přehledu a v exportu, nejen ve zdrojovém kódu. Modelové křivky mohou sdílet rodinu ECMWF; jejich licence ani odlišný distributor z nich nedělají nezávislé modely.

### Podmínky přístupu a otevřená rizika

1. **Open-Meteo:** potvrzeno nekomerční omezení bezplatného API a limity 600/min, 5 000/h, 10 000/den, 300 000/měsíc. Přibližně pět bodových dotazů za hodinu je malý objem, ale neuděluje oprávnění ke komerčnímu použití. Placená služba nebyla zřízena. Konkrétní povahu investorova použití je třeba vyřešit před produkční aktivací. [Podmínky](https://open-meteo.com/en/terms)
2. **MET Norway:** podmínky revidované 5. 11. 2026 vyžadují identifikující User-Agent s reálným kontaktem nebo dohledatelným projektovým webem. Výchozí lokální popis aplikace není plnohodnotný kontaktní údaj; pro provoz nastavte `WEATHER_USER_AGENT`. Workflow použije skutečnou URL repozitáře, případně repozitářovou proměnnou. U neveřejného repozitáře může být nutný jiný dostupný kontakt. Podmínky výslovně požadují přečtení, pochopení a přijetí oprávněnou lidskou osobou; toto review takové přijetí nepředstírá. [Podmínky MET](https://docs.api.met.no/doc/TermsOfService)
3. **Cache MET:** čekat alespoň do `Expires`, používat přesné předchozí `Last-Modified` v `If-Modified-Since`, podporovat gzip a souřadnice nejvýše na čtyři desetinná místa; stejný dotaz pro tuto oblast nejdříve za tři hodiny. Stahování zajišťuje centrální kolektor, návštěvníci API nevolají. [Návod klienta](https://docs.api.met.no/doc/locationforecast/HowTO)
4. **ČHMÚ:** nebyl nalezen zveřejněný číselný limit katalogu. Používají se pouze potřebné stanice a cache. Samotná dostupnost adresáře není garancí nepřetržitého provozu.
5. **DWD a Copernicus:** obecná licenční stránka DWD a odkazovaný starší PDF soubor Copernicus nebyly přes výzkumný webový nástroj přímo čitelné. Kontrola proto používá jiný oficiální web DWD a oficiální licenční/ERA5 dokumentaci ECMWF. Nejde o schválení budoucích přímých GRIB adaptérů; jejich konkrétní soubory a podmínky je třeba před zavedením znovu ověřit.
