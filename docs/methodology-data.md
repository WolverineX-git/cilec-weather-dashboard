# Časové rozlišení, mrazivé události a čerstvost v MVP 1.1

## Tři oddělené pohledy na ČHMÚ

`detail_records` uchovává původní dostupné desetiminutové hodnoty vzduchu a půdy, příznaky kvality, čas platnosti a skutečný čas získání. `interval_hours=1/6`. `records` obsahuje samostatné vzorky v celou UTC hodinu pro srovnání s modely; nejde o průměr ani úplnou reprezentaci desetiminutových extrémů. `daily` a `frost_events` vznikají z nejjemnější dostupné řady. Detail vybraného dne vykresluje ČHMÚ po deseti minutách, dlouhé přehledy používají hodinovou řadu.

Denní maximum/minimum vzduchu, denní i noční extrémy a časy pod hranicemi tak zachytí i krátký pokles mezi celými hodinami. Průměr představuje průměr dostupných vzorků stejného nativního kroku. Řídká data MET nejsou časově úplným průměrem. Odchylky vůči ČHMÚ se nadále počítají jen ze společných hodinových vzorků, nikoli odečtením desetiminutového extrému od hodinového modelu.

Úhrn `SRA10M` označuje předchozích deset minut a převádí se na začátek intervalu. Hodinový srážkový úhrn vzniká jen ze šesti dostupných desetiminutových úhrnů. Denní součet v datové vrstvě může být částečný, ale frontend a CSV jej zobrazují pouze při pokrytí celého očekávaného dne.

## Souvislé mrazivé události

Události se počítají odděleně podle zdroje, druhu dat a nastaveného teplotního prahu. Půlnoc je nerozděluje. Dva podprahové vzorky navazují jen tehdy, když čas druhého odpovídá času prvního plus jeho podporovaný nativní interval. Podporujeme desetiminutové a hodinové intervaly; šestihodinový okamžitý bod nedokládá šest hodin souvislého mrazu.

Začátek je čas prvního podprahového vzorku, konec je pravá mez posledního doloženého vzorkového intervalu. Délka je součet podporovaných intervalů, nikoli interpolovaný okamžik překročení hranice. Záznam obsahuje minimum, průměr, počet vzorků, rozlišení, zdroj, typ, práh a kvalitu hranic. Chybějící či neplatná teplota nebo mezera ukončí potvrzenou kontinuitu. Vzniknou oddělené události s `coverage.gaps=true`; délka se přes mezeru neprodlužuje.

`coverage.complete=true` vyžaduje potvrzenou levou i pravou hranici sousedním nepodprahovým vzorkem. Okraj celé řady má neznámou hranici. `ongoing=true` označuje poslední měřený mráz pouze v okolí aktuálního okamžiku (nejvýše dvě nativní periody, alespoň hodinová tolerance), nikoli staré poslední měření po výpadku. Předpovědi a archivované předpovědi jsou od měření oddělené i v událostech.

`daily.longest_frost_hours` zůstává původní statistikou uvnitř kalendářního dne. Nový seznam událostí a sedmidenní přehled mohou ukazovat délku celé události, která přes den přechází. U konsenzu je událost výslovně odvozena z hodinového mediánu, nikoli z mediánu délek událostí jednotlivých modelů.

## Stáří, úplnost a kvalita

`generated_at` a `processed_at` jsou čas zpracování; nezvyšují čerstvost původní hodnoty. `last_success` je čas skutečného získání podle HTTP cache, `last_checked_at` čas pokusu kolektoru. `health.last_observation_at` je poslední platné nativní měření; `health.issued_at` dostupný čas vydání běhu. Neznámý čas vydání zůstává `null`.

Stáří zdroje je nejvyšší z věku získání a dostupného věku posledního měření / vydání. Limity jsou v `config/settings.json` → `freshness_hours`: ČHMÚ 3 h, modely 12 h, ERA5 240 h s ohledem na zpětnou reanalýzu; lze je změnit pro jednotlivé identifikátory. Frontend je znovu posuzuje vůči skutečnému času nebo času offline snímku. Stavy `current`, `stale`, `incomplete`, `unavailable` doplňují původní provozní `status`. Rozpracovaný dnešek může být aktuální, ale neúplný; neúplnost není automaticky výpadek.

Úplnost teploty a srážek je samostatná. Hodiny mohou mít z desetiminutové řady zlomkovou hodnotu; očekávaný počet hodin vychází z místního kalendáře. Při DST se pracuje se skutečnými UTC intervaly: den má 23/25 hodin, noc podle hranic 11/13. Zdroje se nezaměňují a mezery se nevyplňují nulou.

ČHMÚ kódy 0 a 5 jsou přijímány s původním označením. Kód 5 znamená dosud neověřenou operativní kvalitu. Kódy 1–4 a nepovolené příznaky se nepoužijí jako kvalitní přímé měření. Úplná řada operativní kvality neznamená klimatologicky definitivní validaci.
