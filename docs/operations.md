# Provoz a řešení výpadků

## Lokální provoz

Sběr spusťte z kořene projektu příkazem `python -m collector` s Pythonem, do kterého byly nainstalovány `requirements.txt`. Pro vývoj slouží `npm.cmd run dev`; pro kontrolu statické verze `npm.cmd run build` a `npm.cmd run preview`. Na Windows nemusí být příkaz `python` v PATH; alternativou je `py -3`, `.venv/Scripts/python.exe` nebo lokální přenosný interpreter v `.tools/python/python.exe`.

Závislosti instalujte pomocí `npm.cmd ci` a `python -m pip install -r requirements.txt`. Nevypínejte systémovou PowerShell execution policy kvůli npm; použijte `npm.cmd`. Nikdy nezapisujte meteorologická přístupová hesla, klíče nebo osobní kontaktní údaje do `public/`.

## Hodinová automatizace na GitHubu

Workflow `Weather data and dashboard` používá cron `37 * * * *` a ruční `workflow_dispatch`. Cron je nastaven na 37. minutu každé hodiny UTC. Změna letního času nemění hodinovou frekvenci. GitHub může běh zpozdit nebo přeskočit. U veřejného repozitáře bez aktivity mohou být plánované workflow automaticky pozastaveny. Stav ověřte v Actions podle [pravidel plánovaných běhů](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).

Sběr se provádí na výchozí větvi a trvalý adresář `data/` se obnoví z větve `weather-data`. Po úspěšných kontrolách workflow nahrazuje její jediný snapshot commit se zachováním všech aktuálně uchovávaných souborů. `--force-with-lease` chrání před přepsáním neočekávané změny větve. Běžné zdrojové commity na `main` se nezapisují.

Python test suite běží před sběrem. Po sběru produkční guard odmítá demonstraci a úplný výpadek; validovaný meteorologický stav se uloží před kontrolou a buildem frontendu, takže chyba buildu neztratí nové forecasty. Dashboard artifact lze stáhnout z běhu workflow i při vypnutém Pages deploy. Automatické zveřejnění je možné teprve při `ENABLE_PAGES_DEPLOY=true` a zapnutých GitHub Pages s nasazováním z Actions.

## Diagnostika

Automatický časovač ověřujte skutečným během s událostí `schedule`, například:

```powershell
gh run list --repo WolverineX-git/cilec-weather-dashboard --event schedule --limit 5 --json databaseId,event,status,conclusion,createdAt
```

Stav workflow `active`, platný cron, úspěšný `push` ani ruční `workflow_dispatch` samy o sobě nedokazují funkční časovač. Zkontrolujte také výchozí větev, oprávnění Actions a [stav GitHubu](https://www.githubstatus.com/). Workflow vzniklo během [incidentu 2. prosince 2026](https://www.githubstatus.com/incidents/121bhnw0ptrb), při kterém GitHub hlásil ztracené spouštěcí události. Po incidentu se hodinový cron změnil ze 17. na 37. minutu, aby se plán znovu zaregistroval. Obnovení ověřte dvěma po sobě jdoucími běhy `schedule`, zápisem na `weather-data` a porovnáním posledního měření v archivu a na Pages.

| Problém | Kontrola a náprava |
|---|---|
| Jeden zdroj hlásí chybu | Ověřte jeho `last_success`, chybovou zprávu a dostupnost oficiálního rozhraní. Ostatní zdroje mohou pokračovat. |
| Všechna data jsou stará | Zkontrolujte poslední Actions běh, lokální síť, DNS, certifikáty a zda byl spuštěn kolektor. |
| Teploty nebo noc chybějí | Ověřte skutečný horizont poskytovatele a dostupnost hodin; nedoplňujte nuly ani odhadované měření. |
| ČHMÚ chybí po prvním spuštění | Ověřte otevřená data a stanici podle `providers.md`; některé historie se získávají až postupným sběrem. |
| API vrací 403 nebo 429 | Respektujte podmínky, User-Agent, identifikaci a intervaly; neobcházejte omezení agresivním opakováním. |
| Actions nemůže uložit stav | Ověřte `contents: write`, oprávnění `GITHUB_TOKEN` a pravidla pro větev `weather-data`; neměňte ochranu `main`. |
| Push odmítne force-with-lease | Pravděpodobně se změnila provozní větev. Zkontrolujte její původ; nový workflow ji znovu načte. |
| Pages nejsou dostupné | Ověřte opt-in proměnnou, Pages Source, úspěch deploy jobu a Astro `base` pro cestu repozitáře. |
| Python nenajde časové pásmo | Nainstalujte přesně určené závislosti; Windows potřebuje balíček `tzdata`. |
| CSV má v Excelu špatné znaky nebo čísla | Použijte řízený import UTF-8, oddělovač středník a desetinnou tečku. Export obsahuje UTF-8 BOM. |

Zachované poslední dobré údaje nejsou důkazem čerstvosti. Při diagnostice vždy rozlišujte `generated_at` celého souboru, `last_success` zdroje, `acquired_at` záznamu a vlastní čas platnosti `time`.

## Retence a záloha

Zálohujte větev `weather-data` nebo provozní adresář `data/`, pokud chcete uchovat starší běhy předpovědí nad rámec nejméně 365denní retence. Samotné aktuální API neumí obecně dodat předchozí forecasty. Surová data ani lokální `.tools/`, `.venv/`, `node_modules/` a `dist/` nepatří do historie zdrojové větve.

Při ztrátě provozního stavu začne kolektor znovu z dostupných zdrojů. Dashboard zůstává použitelný v rozsahu aktuálně získatelných dat, ale ztracené lokálně archivované předpovědi nelze vydávat za obnovenou historii.

## Dokumentace GitHub Actions

Použité akce a nastavení vycházejí z oficiálních návodů [checkout](https://github.com/actions/checkout), [setup-node](https://github.com/actions/setup-node), [setup-python](https://github.com/actions/setup-python), [upload-artifact](https://github.com/actions/upload-artifact), [upload-pages-artifact](https://github.com/actions/upload-pages-artifact) a [deploy-pages](https://github.com/actions/deploy-pages). Před první aktivací po delší době zkontrolujte dostupnost verzí a aktuální podmínky hostingu.
