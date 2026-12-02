# Čilec · Meteorologický dashboard

**MVP 1.1 / verze 1.1.0.** Vývoj probíhá na `feature/mvp-1.1`, původní `main` zůstává beze změny. Větev se bez schválení neslučuje a nic se nepublikuje. Stav A01–E03 a výsledky jsou v [reportu MVP 1.1](docs/mvp-1.1-report.md).

Lokální, statická aplikace v češtině pro porovnávání meteorologických podmínek v Čilci u Nymburka. Python stahuje a zpracovává skutečně dostupná data, Astro a Chart.js je zobrazují bez aplikačního backendu. Dashboard slouží jako podklad pro jednání se stavebním dozorem; nerozhoduje o vhodnosti provedení stavebních prací.

## Rychlé spuštění ve Windows

Požadavky: Git, Node.js 24 LTS s npm, Python 3.12 nebo novější a přístup k veřejným meteorologickým rozhraním. Vývoj probíhá v PowerShellu. Použití `npm.cmd` obchází omezení spouštění PowerShell skriptů, aniž mění bezpečnostní politiku systému.

V předaném pracovním adresáři je již připraven přenosný Python 3.13.11 se závislostmi. Pro místní spuštění lze použít:

```powershell
.\.tools\python\python.exe -m collector
npm.cmd run dev -- --host 127.0.0.1 --port 4321
```

Přenosný interpreter `.tools/` se neverzuje. Na jiném počítači nebo po čistém klonování nejprve nainstalujte běžný Python 3.12+ z [oficiálních Windows distribucí](https://www.python.org/downloads/windows/). Pro vývoj použijte plnou instalaci s `pip`, modulem `venv` a launcherem `py`; samotný embeddable ZIP tyto nástroje standardně neobsahuje. Volba instalace pro aktuálního uživatele stačí. Otevřete nový PowerShell a ověřte `python --version` nebo `py -3 --version`, potom spusťte:

```powershell
npm.cmd ci
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m collector
npm.cmd run dev -- --host 127.0.0.1 --port 4321
```

Otevřete <http://127.0.0.1:4321/>. Proces vývojového serveru musí zůstat spuštěný. Pokud `python` není v PATH, nahraďte příkaz pro vytvoření prostředí příkazem `py -3 -m venv .venv`; další příkazy už používají konkrétní interpreter prostředí. Aktivace `.venv` není potřeba. Podrobnosti vysvětlují [Windows instalace Pythonu](https://docs.python.org/3.13/using/windows.html) a [dokumentace venv](https://docs.python.org/3/library/venv.html).

Dashboard načítá poslední zpracovaný soubor `public/data/dashboard.json`. Nový sběr spusťte znovu příkazem `python -m collector` s odpovídajícím interpreterem. Lokální vývojový server sám sběr meteorologických dat neplánuje. Po budoucím připojení ke GitHubu jej zajišťuje připravený hodinový workflow.

## Samostatný HTML soubor pro sdílení

```powershell
npm.cmd run export:html
```

V kořeni projektu vznikne `cilec-weather-dashboard.html` (přibližně 1,8 MB s desetiminutovým detailem). Tento jediný soubor lze poslat e-mailem nebo jinak předat a otevřít dvojklikem v běžném prohlížeči bez serveru a instalace. Obsahuje JavaScript grafů, styly, ikonu i poslední uložená meteorologická data; nepotřebuje připojení k internetu. Odkazy na dokumentaci poskytovatelů se otevírají pouze na vyžádání.

Sdílená verze je označený snímek: souhrny a časová osa jsou ukotveny k `generated_at`, takže se při pozdějším otevření neposouvají podle hodin příjemce. Data se v ní automaticky neobnovují. Chcete-li aktuálnější snímek, spusťte nejprve kolektor a potom znovu export. Offline soubor používá dostupná systémová písma. Vygenerovaný HTML soubor se neukládá do Git historie; zdrojový exportní postup ano.

## Kontroly a build

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s collector/tests -v
npm.cmd test
npm.cmd run check
npm.cmd run build
npm.cmd run preview -- --host 127.0.0.1 --port 4321
```

Výsledkem sestavení je adresář `dist/`. Verze závislostí JavaScriptu jsou uzamčeny v `package-lock.json`; Python závislosti jsou uvedeny s přesnými verzemi v `requirements.txt`.

## Funkce a význam dat

- Přehledové karty s původem predikcí, stářím dat a stavem zdrojů.
- Denní sloupcový přehled a navázaný hodinový graf s výběrem dne, zdroje a období.
- Rozlišení měření, historických modelových hodnot a předpovědí; chybějící údaje zůstávají chybějícími.
- Porovnání zdrojů, sledování mrazu, srážek a dostupné modelové teploty půdy.
- Denní tabulka, CSV export, tisk, světlý a tmavý režim.
- Sedmidenní přehled s jednotnou teplotní stupnicí a navázáním na detail dne.
- Konsenzus čerstvých modelů: medián, min/max a rozpětí nejméně dvou jedinečných modelových rodin; MET a IFS se nepočítají dvakrát.
- Desetiminutové extrémy ČHMÚ, zlomkové doby pod prahem a souvislé události přes půlnoc včetně mezer a probíhajícího mrazu.
- Konfigurovatelná čerstvost zdrojů, neměnné forecasty a nejméně roční oddělený archiv.

## Explicitní demonstrační režim

Příkaz `npm.cmd run demo:generate` vytvoří pouze oddělený soubor `public/demo/dashboard.json`. Otevřete <http://127.0.0.1:4321/?demo=1>. Jde o výslovně označené fiktivní scénáře; produkční URL bez parametru načítá pouze skutečná data a při výpadku na demo nepřechází.

Demonstrační HTML vytvoří `npm.cmd run export:html:demo` jako `cilec-weather-dashboard-demo.html`. Označení fikce zůstává v HTML, CSV i tisku. Produkční workflow demonstraci odmítá a odstraňuje `dist/demo` před případnou publikací.

Výchozí rozsah nabízí 14 dnů historie a 14 dnů výhledu; dnešní den je v grafu zvlášť označen. Skutečné pokrytí závisí na zdroji. Denní období je 06:00–18:00; noc 18:00–06:00 následujícího dne patří k datu začátku noci. Rozhraní pracuje v `Europe/Prague`, uložené časy v UTC. Neúplný den, noc či zdroj nesmí být interpretován jako úplný.

ČHMÚ je referenční zdroj měření. Open-Meteo a MET Norway dodávají modelové hodnoty. Rozpětí dostupných modelů není interval spolehlivosti a jednotlivé modely nemusí být nezávislé. Dostupnost, licence, stanice a omezení jsou popsány v [přehledu zdrojů](docs/providers.md).

## Struktura

```text
collector/                Python adaptéry, agregace, sběr a testy
data/raw/                 surové odpovědi zdrojů (lokální provozní data)
data/normalized/          normalizované záznamy
data/archive/             komprimované předchozí předpovědi
data/history/             roční referenční měření a reanalýzy
public/data/              poslední JSON pro frontend
public/demo/              oddělená výslovná demonstrace
src/                      Astro frontend a Chart.js
docs/                     architektura, metodika, provoz a ADR
.github/workflows/        hodinový sběr, ověření, sestavení a volitelný deploy
```

## Následné propojení s GitHubem

Projekt se nyní provozuje lokálně. Vzdálený repozitář nebyl vytvořen a aplikace se tímto postupem automaticky nezveřejňuje.

1. Po kontrole kódu a architektury vytvořte na GitHubu prázdný repozitář. Před veřejným zveřejněním ověřte, zda licence dat dovolují zamýšlený způsob použití, zejména bezplatné nekomerční rozhraní Open-Meteo.
2. Připojte jej a odešlete lokální historii:

   ```powershell
   git remote add origin https://github.com/VAS_UCET/cilec-weather-dashboard.git
   git push -u origin main
   ```

3. V Actions povolte workflow. Sběr lze spustit ručně přes **Actions → Weather data and dashboard → Run workflow**; plán je každou hodinu v 17. minutě UTC. GitHub negarantuje přesný čas spuštění.
4. Workflow zakládá a spravuje pomocnou větev `weather-data`. Ukládá v ní provozní adresář `data/` jako jediný aktuální snapshot commit. Nepoužívejte tuto větev pro zdrojový kód ani ruční úpravy.
5. Pro zveřejnění až po samostatném rozhodnutí nastavte **Settings → Pages → Source → GitHub Actions** a repozitářovou proměnnou `ENABLE_PAGES_DEPLOY` na `true`. Bez této proměnné workflow pouze sbírá, ověřuje a sestavuje.

Workflow odvozuje `SITE_URL` a `BASE_PATH` pro standardní GitHub Pages z účtu a názvu repozitáře; případnou vlastní doménu nebo jinou cestu nastavte stejnojmennými repozitářovými proměnnými. Pro lokální sestavení zůstává výchozí kořen `/`.

Workflow používá vestavěný `GITHUB_TOKEN`; žádný osobní token ani meteorologický klíč se nepřidává do frontendu. Standardní GitHub-hosted runnery jsou ve veřejných repozitářích bez poplatku za výpočet; u soukromých repozitářů a ukládání artefaktů sledujte limity svého tarifu. Podmínky uvádí [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions). Přesná hodinová dostupnost ani bezplatnost všech budoucích služeb není zaručena.

## Dokumentace

- [Architektura aplikace a dat](docs/architecture.md)
- [Datový slovník](docs/data-dictionary.md)
- [Zdroje, licence a referenční stanice](docs/providers.md)
- [Uživatelská příručka a metodika](docs/user-guide.md)
- [Provoz a řešení výpadků](docs/operations.md)
- [Desetiminutová data, mrazivé události a čerstvost](docs/methodology-data.md)
- [Metodika konsenzu a demonstrace](docs/consensus.md)
- [Roční retence a odhad růstu](docs/retention.md)
- [Posouzení doplňkových stanic](docs/stations.md)
- [Review GitHub Actions](docs/workflow-review.md)
- [Rozsah ověření a ruční kontrola](docs/testing.md)
- [Známá omezení a další rozvoj](docs/limitations.md)
- [Architektonická rozhodnutí](docs/adr/0001-static-architecture.md)

Teploty 0 °C a +5 °C jsou orientační ukazatele. Měření vzduchu ani modelová teplota půdy nenahrazují měření skutečné teploty podloží, betonové směsi či konstrukce na staveništi.

## Dodatečné B03/C05

Výchozí hlavní předpověď je nyní aritmetický průměr, historie ERA5 pro bod Čilce zůstává nezávislá na modelu. Metodika, omezení lokálních dat a předání: [B03/C05](docs/b03-c05-final.md). Předchozí preferenci denního mediánu v hlavním pohledu nahrazuje [ADR 0007](docs/adr/0007-simple-filters-and-average.md); medián zůstává v analytice.
