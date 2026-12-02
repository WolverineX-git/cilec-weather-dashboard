# Doplňkové posouzení stanic v okolí Čilce

Ověřeno **2. 12. 2026** z oficiálních souborů [meta1 – stanice](https://opendata.chmi.cz/meteorology/climate/now/metadata/meta1-20261202.json), [meta2 – měřené prvky](https://opendata.chmi.cz/meteorology/climate/now/metadata/meta2-20261202.json) a denních souborů ČHMÚ. Referenční bod obce je 50.219394° N, 14.981648° E, 196 m n. m.; nejde o parcelu. Vzdálenosti jsou Haversinovým výpočtem, zaokrouhlené na 0,1 km.

| Stanice / WIGOS | Vzdálenost | Výška / rozdíl k Čilci | Teplota a půda | Srážky | Posouzení |
|---|---:|---:|---|---|---|
| Poděbrady H3PODE01 / `0-203-0-11617` | 13,9 km | 189 m / −7 m | T, půda 5/10/20/50 cm | 10 min / 1 h | Zachovat jako hlavní teplotní referenci. |
| Semčice P2SEMC01 / `0-203-0-11561` | 16,5 km | 234 m / +38 m | T, půda 5/10/20/50 cm | 10 min / 1 h | Nejvhodnější doplněk pro prostorové porovnání, samostatná identita. |
| Brandýs nad Labem–St. B. P2BRAN01 / `0-203-0-11563` | 23,1 km | 179 m / −17 m | T, půda 5/10/20/50 cm | 10 min / 1 h | Výškově podobná alternativa; vzdálenější a s jinou expozicí. |
| Mrzky P2MRZK01 / `0-203-0-10406037001` | 23,1 km | 260 m / +64 m | T; půda v metadatech nenalezena | 10 min / 1 h | Větší výškový rozdíl, nižší priorita. |
| Kostomlaty nad Labem P2KOST01 / `0-203-0-10407027001` | 4,4 km | 185 m / −11 m | Bez T v aktuálních otevřených prvcích | 10 min / 1 h | Vhodné jen jako blízký srážkový doplněk; nenahrazují teplotní referenci. |

Souřadnice Semčic jsou 50.3671° N / 15.0036° E, Brandýsa 50.189691° N / 14.660559° E. Metadata evidují začátek stanice Semčice v roce 1914, Poděbrady 1925 a Brandýs 1924; **datum vzniku stanice není důkazem úplné digitální desetiminutové řady po celou dobu**.

## Živé ověření dostupnosti a kvality

U všech pěti kandidátů byly ověřeny soubory 2. 12. v [now/data](https://opendata.chmi.cz/meteorology/climate/now/data/), 1. 12. a 18. 11. v [recent/data/10min](https://opendata.chmi.cz/meteorology/climate/recent/data/10min/). Vzor pro Semčice je `10m-0-203-0-11561-20261201.json`.

- Poděbrady, Semčice a Brandýs: oba zkoumané minulé UTC dny měly **144/144** dostupných desetiminutových T, T05 a srážkových vzorků. Mrzky měly 144/144 T a srážkových vzorků, bez T05.
- Nejnovější zkoumaný den obsahoval v době analýzy 84 vzorků T do **13:50 UTC**. Dnešek je rozpracovaný, nikoli celý neúplný den po výpadku.
- Historické vzorky nesly kvalitu 0 i 5; dnešní dosud nevalidované hodnoty byly 5. Kód 5 se výslovně označuje jako neověřená operativní kvalita. Kódy 1–4 se nepoužívají jako kvalitní přímé měření.
- Kostomlaty měly srážkové vzorky ve stejném rozlišení, ale žádné teplotní vzorky.

Toto je kontrola dvou celých dnů a jednoho rozpracovaného dne, nikoli dlouhodobý audit spolehlivosti. Starší data jsou katalogizována v [historical/data](https://opendata.chmi.cz/meteorology/climate/historical/data/); dostupnost konkrétního staršího prvku je nutné ověřit pro požadovaný rok.

## Terén a reprezentativnost

Z podobné výšky Poděbrad a Brandýsa a jejich polohy v širším Polabí lze pouze orientačně usuzovat na vhodnější srovnání s níže položeným Čilcem než u výše položených Mrzek. Semčice jsou o 38 m výše a severněji; odlišný radiační mráz a inverze jsou důvodem pro porovnání, nikoli pro mechanickou teplotní korekci.

Současná veřejná metadata **nepopisují detailně zastínění, vegetaci, sklon, povrch a bezprostřední expozici čidel**. Přesnou shodu mikroklimatu proto nelze potvrdit a v aplikaci se nezavádí nedoložená výšková korekce. Pro staveniště zůstává rozhodující vlastní měření umístěné a zdokumentované na místě.

## Doporučení a připravené začlenění

Používat jednu stabilní referenci **Poděbrady** a volitelně přidat **Semčice** jako nezávislou stanici měření. Neprůměrovat dvě různá místa do údajného měření pro Čilec a nevkládat stanice do konsenzu předpovědních modelů. Při vyhodnocování chyb modelů uvádět, vůči které stanici se porovnává.

Příklad doplňkové stanice je v [config/stations.example.json](../config/stations.example.json). Její položku `additional_stations` lze vložit do `config/settings.json`; výchozí seznam je prázdný. Poděbrady zůstávají referencí a Semčice získají vlastní `source_id`, metadata, hodinovou řadu, desetiminutový detail, agregace a stav dostupnosti. Přidání další stanice zvýší zejména počáteční počet stahovaných denních souborů, proto je vhodné začít jedním doplňkem.
