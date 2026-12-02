# B03/C05 – předání změn

## Historická data: rozhodnutí a omezení

Ověřeno 2. 12. 2026. Centrální historie je **ERA5 pro veřejný souřadnicový bod Čilce**, hodinová modelová reanalýza (rastr 0,25°, přibližně 25 km), nikoli přímé měření v obci ani plošný průměr katastru. Data jsou zpožděná přibližně pět dnů; poslední nevyplněné dny zůstávají prázdné. Poděbrady zůstávají doplňkovou měřenou referencí a volbou v pokročilém nastavení. Změna předpovědi historii nemění.

- [Agropočasí](https://agropocasi.cz/) nabízí katastrální denní historii, ale při kontrole hlásilo nedostupný server ČZU. [Oficiální metodika ČHMÚ](https://www.chmi.cz/files/portal/docs/reditel/SIS/nakladatelstvi/assets/metodika_agropocasi.pdf) popisuje interpolaci staničních hodnot do rastru 500 × 500 m a agregaci za katastry. Jde o interpolované hodnoty, nikoli měření přímo v Čilci. Nebyl doložen stabilní veřejný dokumentovaný endpoint pro automatizovanou historickou řadu Čilce. [Podmínky portálu](https://agropocasi.cz/navody) dovolují šíření map/grafů/textů v nezměněné podobě s uvedením zdroje; toto není samo o sobě doložením práva redistribuovat vlastní transformovaný datový produkt. Není proto integrován neověřený adaptér ani scraping.
- [ČHMÚ](https://www.chmi.cz/namerena-data/data-z-mericich-stanic/prumerna-denni-teplota) zveřejňuje i interpolované mapy. [Otevřený katalog](https://opendata.chmi.cz/meteorology/) poskytuje použitá měření stanic, ale nebylo ověřeno automatizovatelné rozhraní dlouhé interpolované hodinové řady přímo pro Čilec. Existence mapy nedokládá export celé historie nebo shodnou metodiku nočních minim.
- [Open-Meteo](https://open-meteo.com/en/docs/historical-weather-api) dokládá hodinovou historii ERA5 od 1940, ERA5-Land od 1950 a IFS od 2017. Existující adaptér již získává skutečnou dostupnou reanalýzu pro souřadnice Čilce. Licence dat CC BY 4.0 vyžaduje atribuci; bezplatný přístup k API je nekomerční. Denní hodnoty se počítají z hodin, nikoli naopak. Původní producent je Copernicus/ECMWF, API provozuje Open-Meteo.

ERA5 je tedy zvolená nejvhodnější **ověřená automatizovatelná** lokální modelová historie v současném projektu. Nepředstírá vyšší prostorovou přesnost než má. Případná budoucí dostupnost licenčně vyjasněného rastru Agropočasí je důvodem k novému rozhodnutí, nikoli k fabrikaci hodinových hodnot z denních dat.

## Ovládání a výpočet

Hlavní výběr nabízí jen průměr, ALADIN, Yr.no, ECMWF, ICON a GFS. Období zůstává historie/předpověď/celé období. Pro historii je modelový filtr deaktivovaný. Zvolený model se nepřepíná na náhradní, pokud chybí horizont. Historický zdroj je v pokročilém nastavení; samostatná analytika uchovává všechny původní zdroje i medián.

Průměr má stejnou váhu pro každou jedinečnou způsobilou modelovou rodinu ve stejném UTC okamžiku. MET a IFS nejsou počítány dvakrát. Zastaralé a neplatné hodnoty jsou vyřazené, chybějící člen se nenahrazuje nulou. Hodinové záznamy uchovávají také medián, min/max, rozsah a počet členů. Při jediném modelu rozsah není potvrzeným konsenzem. Denní/noční agregace hlavního průměru vznikají **z hodinové průměrné křivky**; úsečky a doplňkový rozsah ukazují jinou veličinu, rozpětí úplných modelových extrémů.

Hlavní tabulka a CSV vycházejí ze stejného výběru historie a předpovědi; tisk používá aktuálně zobrazený stav. localStorage uchovává období, model, rozsah, rozpětí a doplňkové křivky s validací uložených hodnot. Výchozí křivky jsou historie a zvolená předpověď; doplňkové křivky jsou v rozbalitelném porovnání. Rozpětí lze vypnout.

## Ověření a předání

Automatické testy pokrývají průměr oproti mediánu, deduplikaci, nedostupné předpovědi, zachování historických exportních řádků při změně modelu, zákaz fallbacku, validaci a serializaci filtrů. Původní testy pokrývají stáří, horizonty, CSV, demo a offline export. Výsledky posledního běhu uvádí výstup testů; viz také `docs/testing.md`.

Vizuální a interakční ověření browserem zůstává nástrojově omezené, jak je popsáno v `docs/testing.md`; není vydáváno za provedené. Zvláště náhled tisku, dotyk a viewporty musí projít ručním review. Historické interpolované API nemá potvrzenou dostupnost, takže se používá výše popsaná transparentní alternativa.

Výstupy: `cilec-weather-dashboard.html`, `cilec-weather-dashboard-demo.html`, lokální URL http://127.0.0.1:4321/. Vše zůstává na `feature/mvp-1.1`, bez sloučení nebo publikace. Pro GitHub Pages zůstává deploy vypnutý a před jeho zapnutím je třeba review vzhledu a licenční způsobilosti zamýšleného použití.
