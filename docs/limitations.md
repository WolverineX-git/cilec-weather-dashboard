# Známá omezení a další rozvoj

## Pokrytí dat

Požadované období 28 dnů není příslibem úplnosti každého poskytovatele. Jednotlivé zdroje mají odlišnou historii, frekvenci aktualizace a horizont. Za koncem dostupnosti se údaje nedoplňují. ČHMÚ stanice je referencí pro měření v jejím vlastním místě; nevypovídá o přesné teplotě na stavební parcele.

Historické modelové hodnoty Open-Meteo nejsou přímá měření. Veřejné rozhraní MET Norway Locationforecast poskytuje aktuální předpověď a neumožňuje libovolně stáhnout celou historickou řadu této předpovědi; archiv vzniká až od provozu kolektoru. Některé vzdálenější intervaly MET Norway mají řidší krok než hodinu. ALADIN je integrován prostřednictvím Open-Meteo s vlastním třídenním horizontem. Přehled ověřených rozhraní a stanice je v [dokumentaci poskytovatelů](providers.md).

Řídké šestihodinové body se neinterpolují a nedokládají počet hodin pod prahem. Srážky MET Norway se využívají pouze tam, kde existuje hodinový `next_1_hours` úhrn. ČHMÚ má desetiminutový detail a nativní agregace; dlouhé přehledy a společné srovnání používají hodinové vzorky.

Modelová hodinová data i desetiminutová měření mohou minout špičku mezi dostupnými vzorky; ČHMÚ v MVP 1.1 již neztrácí známý desetiminutový extrém výběrem celých hodin. Minimum noci a počet hodin mrazu jsou při neúplném pokrytí pouze částečným výsledkem. Konec prognózy může pokrýt den a nepokrýt celou navazující noc. Modelovou teplotu půdy zobrazujeme jen s dostupnou hloubkou a nesrovnáváme odlišné hloubky jako totožnou veličinu.

## Porovnání a nejistota

Více předpovědí neznamená stejný počet nezávislých modelů. MET Norway používá pro ČR globální modelové podklady a některé zdroje Open-Meteo mohou používat související modely. Rozpětí se proto neprezentuje jako interval spolehlivosti. Odchylka vůči stanici obsahuje také prostorový rozdíl, ne pouze chybu modelu.

Datový model archivuje původ a časy potřebné pro budoucí hodnocení předstihu 1/3/5/7/10 dnů. Dlouhodobé statistické vyhodnocení nelze získat ihned po prvním spuštění; vyžaduje dostatečný archiv forecastů a časově shodných skutečných měření. Retence MVP 1.1 je konfigurovatelná, nejméně 365 dnů; roční forecasty a referenční měření se drží odděleně od krátkého veřejného okna. Víceleté analýzy vyžadují zálohu a posouzení růstu.

Při dalších sběrech se dříve získané předpovědi pro již minulé okamžiky začnou zobrazovat jako archivované předpovědi. Tato historie vzniká pouze od spuštění kolektoru a zůstává odlišena od měření. Operativní ČHMÚ data mohou mít příznak dosud neověřené kvality a mohou být později opravena; původní příznaky zůstávají u záznamů zachovány.

## Provoz a nasazení

Vizuální kontrola skutečně vykresleného webu na desktopu a mobilu zůstává otevřená kvůli omezení dostupné automatizace prohlížeče ve Windows. Úspěšné sestavení a testy výpočtů toto ověření nenahrazují. Rozsah kontrol a postup ručního ověření jsou v [záznamu testování](testing.md).

Aplikace funguje bez vlastního backendu, ale aktualizace závisí na běžícím sběru a dostupnosti externích API. Lokálně se kolektor spouští ručně. Připravená GitHub automatizace začne běžet až po připojení repozitáře a povolení Actions. GitHub negarantuje přesné hodinové spuštění. Nasazení na Pages zůstává vypnuté do explicitního nastavení repozitářové proměnné.

Bezplatný Open-Meteo endpoint má podmínky nekomerčního použití a limity. Použití investorem pro podnikatelskou činnost je nutné posoudit podle konkrétních podmínek poskytovatele; veřejná licence samotných dat automaticky nerozšiřuje oprávnění bezplatného API. Alternativou je odpovídající tarif nebo jiný vhodný otevřený zdroj. Licence a limity se mohou změnit.

## Další rozvoj

1. Vyhodnocení archivovaných forecastů podle předstihu a společných platných hodin, s uváděním velikosti vzorku.
2. Dlouhodobé oddělené úložiště namísto rostoucího Git archivu a jeho zálohování.
3. Přímý adaptér otevřených GRIB2 dat ALADIN jako alternativa k prostředníkovi Open-Meteo; posoudit datový objem a výpočetní nároky.
4. Vlastní místní měření vzduchu a teploty půdy na stavbě s evidencí umístění a kalibrace.
5. Provozní sledování výpadků a testování změn schémat oficiálních rozhraní.

Před jakýmkoli zveřejněním je plánována uživatelská kontrola, architektonické review a code review.


Historie ERA5 se automaticky doplňuje celým denním záznamem ČHMÚ Poděbrady, pokud den v ERA5 chybí nebo má méně dostupných denních teplotních statistik. Zdroj a typ zůstávají uvedené v detailu, tabulce a CSV; teploty ze stanice vzdálené přibližně 14 km se nevydávají za reanalýzu pro bod Čilce. Denní hodnoty různých zdrojů se navzájem neslučují.
