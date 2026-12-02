# Roční retence a odhad růstu

MVP 1.1 používá `archive_retention_days=365` v `config/settings.json`; produkční kolektor vyžaduje alespoň 365 dnů, vyšší hodnoty jsou možné. Délka provozu nenahradí chybějící předchozí historii. Data před prvním sběrem nevznikají dodatečnou fabrikací.

## Co se uchovává

- `data/archive/<source>/`: neměnné gzip snímky úplných předpovědí ještě před zkrácením veřejného časového okna. Identita rozlišuje zdroj, model, dostupný čas vydání nebo výslovně čas získání a obsahový hash. Stejná akvizice se nepřepíše; stejný vědecký obsah při novém stažení se neduplikuje. Neznámé `issued_at` zůstává `null`.
- `data/history/<source>/<kind>/YYYY-MM-DD.json.gz`: dlouhodobá referenční měření včetně desetiminutového detailu a reanalýzy v UTC dnech. Na rozdíl od forecastů jsou to nejnovější známé hodnoty; oprava poskytovatele může opravit denní referenční soubor. Původ zůstává u jednotlivých záznamů.
- `data/normalized/` a veřejný JSON: omezené provozní okno přibližně 16 dnů historie a dostupný forecast, nikoli celý roční archiv. Frontend roční archiv nestahuje.
- `data/raw/`: omezená cache zdrojových odpovědí. Historické surové dny ČHMÚ se prořezávají, aby z nich nevznikal druhý neomezený archiv.

Po výpadku se používají poslední skutečná data se starým časem získání. Nevzniká falešný nový běh ani nová kopie forecastu zkráceného podle dnešního času. Gzip používá deterministický čas hlavičky; data se zapisují atomicky. Starší legacy soubory se nemigrují přepsáním a při nejasném názvu se zachovají k prověření.

## Měřený základ a projekce

Pět úplných skutečných snímků z 2. 12. 2026 mělo gzip velikosti: ALADIN **671 B / 72 bodů**, MET **844 B / 93 bodů**, IFS **2 238 B / 363 bodů**, ICON **1 154 B / 181 bodů**, GFS **2 228 B / 384 bodů**. Součet jedné sady je **7 135 B**. Jde o malý počáteční vzorek; kompresní poměr a délka horizontu se mění.

| Doba | 4 různé sady denně (plánovací model) | 24 různých sad denně (konzervativní hodinový scénář) |
|---|---:|---:|
| 30 dnů | 0,82 MiB | 4,90 MiB |
| 180 dnů | 4,90 MiB | 29,40 MiB |
| 365 dnů | 9,93 MiB | 59,61 MiB |

Čtyři sady odpovídají častým šestihodinovým modelovým cyklům; API může změnit obsah i mezi nimi a změna denního okna také může vytvořit nový obsah. Deduplikace proto negarantuje přesně čtyři sady. Horní scénář předpokládá nový obsah při každém hodinovém sběru. Při více bodech, stanicích či modelech objem roste. Jednotka MiB je 1 048 576 B.

K tomu plánujeme **3–10 MiB ročně na jednu desetiminutovou referenční stanici**, reanalýzu, metadata a opravy (rezerva, nikoli změřený roční provoz). Aktuální raw cache měla přibližně 167 KiB, normalizovaná data 37 KiB a denní souhrn 3 KiB. Celkový plánovací rozsah dosažitelného ročního meteorologického stavu je přibližně **15–80 MiB**, s rezervou doporučujeme rozpočet **100–200 MiB** a měsíční sledování skutečné velikosti.

## Git, přenos a kompromisy

Historický archiv se neposílá do `public/` ani běžného Pages artefaktu. Zůstává v oddělené větvi `weather-data`, která obsahuje jediný aktuální root snapshot se všemi uchovanými gzip soubory. Neměnné soubory se v Gitu sdílejí podle obsahu; neukládá se celý roční archiv jako nová samostatná kopie při každé hodině.

Přepis větve přesto nezaručuje okamžitý garbage collection nedosažitelných commitů a měněných provozních blobů na GitHubu. Každý nový runner navíc přenáší aktuální datový stav. Pro 15–80 MiB na konci roku může hodinové plné stahování znamenat zhruba 10–56 GiB za 30 dnů; skutečné přenosy závisí na Git pack/delta a hostingu. Rok provozu nebyl měřen ani odsimulován cloudovým runnerem.

Roční retence je pro tento jeden bod při současné kompresi proveditelný lokální plán. Před cloudovou aktivací je nutné sledovat velikost repozitáře, dobu checkoutu, datový přenos a tarify. Pokud by růst převýšil rozpočet, doporučujeme pravidelné bezplatné lokální zálohy měsíčních archivů a oddělení dlouhodobého archivu od provozní větve; případné zkrácení online retence musí být samostatné schválené rozhodnutí. Tato iterace retenci nesnižuje a nezavádí placené služby ani externí databázi.
