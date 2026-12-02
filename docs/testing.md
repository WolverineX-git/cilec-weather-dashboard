# Ověření MVP a zbývající ruční kontrola

Tento záznam popisuje rozsah ověření při lokálním předání 2. prosince 2026. Aktuální počty testů a jejich výsledek lze znovu získat níže uvedenými příkazy; testovací data nejsou zdrojem produkčního dashboardu.

## Automatizované kontroly

```powershell
.\.tools\python\python.exe -m unittest discover -s collector/tests -v
npm.cmd test
npm.cmd run check
npm.cmd run build
```

Při použití standardního virtuálního prostředí nahraďte cestu k přenosnému Pythonu za `.\.venv\Scripts\python.exe`. Python testy kontrolují časové agregace včetně přechodů času, mezery a kvalitu dat, archivaci, selhání poskytovatelů a HTTP cache. JavaScript testy kontrolují pomocné výpočty a CSV export. Astro provádí kontrolu typů a statické produkční sestavení.

Samostatně byl ověřen formát GitHub Actions YAML, jeho hodinový cron a brána nasazení `ENABLE_PAGES_DEPLOY`. Shellové bloky workflow prošly kontrolou syntaxe `bash -n`. Workflow nebyl spuštěn na GitHubu, protože vzdálený repozitář a publikace nejsou v této etapě povoleny.

Výsledky předání: **29 Python testů a 9 JavaScript testů prošlo**. Astro check vykázal 0 chyb, 0 varování a 0 doporučení. Produkční sestavení prošlo pro kořenovou cestu i podadresář `/cilec-weather-dashboard/`; cesty klientských assetů a JSON pro Pages byly ověřeny ve výstupu.

JavaScript test navíc porovnal agregace všech skutečných zdrojů s nezávislým výsledkem Pythonu včetně každého pole úplnosti. HTTP kontrola `node scripts/smoke.mjs` vrátila 200 pro dashboard, JSON i čtyři klientské skripty; HTML obsahuje pět grafových pláten. Ověřena jedinečnost dvojic typ/čas, UTC formát a nepřítomnost budoucích měření. Kontrola zdrojů nenašla běžné vzory API klíčů nebo privátních klíčů. Tyto kontroly nejsou důkazem skutečného vykreslení grafů.

Živý sběr získal data ČHMÚ Poděbrady, ERA5, ALADIN, MET Norway, ECMWF IFS, ICON a GFS. Rozhodující pro další provoz jsou vždy aktuální stavy a časy zdrojů v JSON, nikoli tento jednorázový záznam.

## Omezení vizuálního ověření

Dodatečně byl vytvořen samostatný offline HTML export. Prošlo všech 11 JavaScript testů (včetně bezpečného vložení JSON, zabalení všech assetů a zachování původu dat), 29 Python testů a Astro check bez chyb. Export byl úspěšně sestaven. Kontrola výsledného souboru porovnává vložená data s produkčním JSON a syntakticky ověřuje vložený JavaScript; nenahrazuje vizuální QA v prohlížeči.

Kontrolu skutečně vykresleného dashboardu v desktopovém a mobilním rozlišení se nepodařilo dokončit. Dostupná automatizace Windows nedokázala spolehlivě zjistit URL prohlížeče, a proto tuto kontrolu nelze označit za úspěšnou. Automatické výpočtové testy ani úspěšné sestavení nenahrazují kontrolu vzhledu, ovládání grafů a náhledu tisku.

Před případným online zveřejněním zbývá na lokální URL ručně ověřit:

1. Rozložení při šířkách přibližně 1440, 768 a 390 px, čitelnost popisků a vodorovné posouvání širokých tabulek.
2. Načtení všech grafů ve světlém i tmavém režimu, původ dat, legendy a viditelnost prahových čar.
3. Výběr dne kliknutím na sloupec i přes datum, navazující noc v hodinovém grafu a návrat k výchozímu zobrazení.
4. Změnu zdroje, rozsahu, teplotních hranic a denních intervalů; soulad grafů, karet, tabulky a CSV.
5. Zobrazení chybějících údajů, kratších horizontů a neúplných nocí bez doplnění hodnot.
6. CSV soubor v tabulkovém editoru včetně UTF-8 znaků, původu dat a časů.
7. Náhled tisku celého dashboardu včetně tabulky, zdrojů, metodiky a času získání.

Součástí tohoto předání není samostatně schválené architektonické review ani code review před publikací.
