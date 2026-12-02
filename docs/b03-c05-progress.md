# Dodatečné B03/C05 – rozpracované změny

Stav: rozpracováno, nikoli dokončené předání. Větev feature/mvp-1.1; main ani publikace se nemění.

## Ověření zdrojů 2. 12. 2026

- https://agropocasi.cz/ nabízí výběr katastru a denní historický pohled; při kontrole stránka výslovně hlásila výpadek serveru ČZU. Z této stránky není doložena strojová dostupnost konkrétní řady pro Čilec ani oprávnění k její redistribuci. Integrace zatím není provedena.
- https://opendata.chmi.cz/ je dostupný otevřený katalog; samotný index nedokládá interpolovanou teplotní historii pro Čilec. Poděbrady zůstávají doloženým skutečným měřením.
- https://open-meteo.com/en/docs/historical-weather-api potvrzuje souřadnicové historické reanalýzy ERA5 0,25 stupně, ERA5-Land 0,1 stupně a IFS 9 km. Jde o modelové hodnoty pro zadaný bod, nikoli měření přímo v obci ani katastrální plošný průměr. Existující ERA5 adaptér zůstává dostupný.

Definitivní volba centrální historie zatím nebyla změněna. Neověřená denní data nejsou interpolována na hodiny.

## Implementovaný základ

src/scripts/average.mjs přidává aritmetický průměr členů vybraných existující kontrolou čerstvosti a deduplikací modelových rodin. Zachovává medián, min/max, rozsah a počty. Denní agregace počítá z hodinové průměrné křivky; rozpětí jednotlivých modelových extrémů uchovává odděleně. Pomocná funkce zatím není zapojena do hlavního dashboardu.

## Zbývající práce

Dokončit analýzu rozhraní a licencí Agropočasí/ČHMÚ, vybrat centrální historii, přestavět hlavní filtry na období a předpověď, sjednotit stav všech panelů/exportů a localStorage, skrýt doplňkové křivky do rozbalitelného porovnání, doplnit intervalové úsečky, regresní testy synchronizace a nový offline export. Současný HTML export stále odpovídá předchozímu MVP 1.1.

## Náhled nového ovládání

Průměr je nyní zapojen do hlavního dashboardu a HTML export byl znovu sestaven. Hlavní modelový seznam obsahuje průměr, ALADIN, Yr.no, ECMWF, ICON a GFS; historická část zůstává při jejich změně stejná (ERA5 pro bod Čilce, se zpožděním). Poděbrady zůstávají referencí skutečného měření. Doplňkové křivky jsou zpočátku skryté v rozbalitelném porovnání. Období a model se ukládají do localStorage. Prošlo 35 JS a 51 Python testů a Astro check/build.

Jde o náhled k review, nikoli konečné potvrzení všech kritérií B03/C05: pokračuje ověření lokálních interpolovaných zdrojů a jejich licencí, zbývají intervalové úsečky denních extrémů a vizuální/interakční kontrola. Předchozí seznam zbývajících prací je tímto částečně překonán.
