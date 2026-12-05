# INC-001 · GitHub Actions nevytváří plánované běhy

**Datum kontroly:** 3. prosince 2026 do 10:16 UTC. Časy v reportu jsou UTC (Praha = UTC + 1 h).

**Stav:** Probíhá diagnostika. Ruční běhy fungují. Přesná příčina chybějících událostí `schedule` zůstává nepotvrzená.

## Potvrzená zjištění

- `gh api` ověřil, že `WolverineX-git/cilec-weather-dashboard` je aktivní veřejný repozitář uživatelského účtu, bez archivace, s výchozí větví `main`. Kód na commitu `b73010f` obsahuje hodinový cron `36 * * * *` a oddělený diagnostický cron `*/5 * * * *`. V době kontroly byly oba workflow ve stavu `active`. [Provozní workflow](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/workflows/weather.yml) · [Diagnostický workflow](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/workflows/scheduler-test.yml)
- Provozní workflow dokončil ruční běh `47073693694` včetně zápisu na `weather-data` a nasazení na Pages. [Provozní běh](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47073693694)
- Diagnostický workflow vznikl v 08:49:10. V 09:26:40, po 37 minutách, GitHub evidoval v repozitáři nula běhů `schedule`. Ruční běh `47076053682` skončil úspěšně a v 09:26:38 vypsal UTC čas, `Event: workflow_dispatch`, `Actor: WolverineX-git` a ID běhu. [Ruční diagnostický běh](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47076053682) · [Plánované běhy v repozitáři](https://github.com/WolverineX-git/cilec-weather-dashboard/actions?query=event%3Aschedule)
- Pouze diagnostický workflow `439374180` byl v 09:27:28 přepnut do `disabled_manually` a v 09:27:31 zpět do `active`. Provozní workflow `438584226` po kontrole hlásil `active`. Oba mezistavy potvrdil čtecí dotaz na Actions API. Druhý ruční běh `47076303568` po aktivaci skončil úspěšně a v 09:28:12 znovu vypsal očekávaný typ události a aktéra. [Ruční běh po aktivaci](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47076303568)
- V 09:31:11 měl repozitář stále nula běhů `schedule`. Po opětovné aktivaci zatím uplynul jeden pětiminutový termín v 09:30 a přibližně minuta po něm. Na závěr o dlouhodobém chování po aktivaci je toto okno krátké.
- CLI je přihlášeno jako `WolverineX-git`. Metadata repozitáře vrací `admin=true`. REST čtení administrativních zásad Actions, výchozích práv tokenu, povolených akcí, retence, self-hosted runnerů a účtování Actions vrací `403 Resource not accessible by integration`. Dotaz na uživatele vrací typ `User` a neposkytuje tarif ani stav 2FA. Odpovědi vymezují oprávnění připojení. Omezení plánovače na úrovni účtu z nich určit nelze. [Oprávnění pro Actions API](https://docs.github.com/en/rest/actions/permissions)
- GitHub Status hlásil komponentu Actions jako `operational` a prázdný seznam otevřených incidentů. Incident z 2. prosince má uvedený začátek 16:26:01 a konec 20:51:24. GitHub během něj informoval o ztrátě některých spouštěcích událostí. Provozní workflow bylo vytvořeno v 16:39:36 během tohoto incidentu. [GitHub Status](https://www.githubstatus.com/) · [Incident GitHubu](https://www.githubstatus.com/incidents/121bhnw0ptrb)

## Hypotézy a hranice závěru

- Souvislost původního výpadku s incidentem je časově možná. Později vytvořený diagnostický workflow v původním repozitáři také nevytvářel plánované běhy. Srovnávací test používá stejný workflow v samostatném repozitáři pod stejným účtem. Příčinu na úrovni účtu nebo služby může potvrdit interní telemetrie GitHubu nebo další kontrolní test.
- GitHub dokumentuje zpoždění i vynechání plánovaných běhů při zatížení. Pravidlo uspání veřejného repozitáře po 60 dnech neaktivity neodpovídá nedávným pushům ani pozorovanému stavu `active`. Omezení pro deaktivovaného aktéra účtu Enterprise Managed Users je dokumentovaná možnost. Aktéra nativního plánu ani jeho status dostupné výsledky nedokládají. [Pravidla události schedule](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

## Srovnávací test v samostatném repozitáři

- Založení repozitáře přes připojené CLI zamítlo GraphQL i REST s `Resource not accessible by integration`. Vlastník vytvořil veřejný testovací repozitář v 09:44:42. Commit `1683075` založil výchozí větev `main` s jediným souborem, shodným s diagnostickým workflow dashboardu. Workflow `439431326` je aktivní od 09:45:34. Používá `ubuntu-latest`, `contents: read`, `*/5 * * * *` a `workflow_dispatch`. [Samostatné diagnostické workflow](https://github.com/WolverineX-git/github-scheduler-diagnostic/actions/workflows/scheduler-test.yml)
- Ruční běh `47079261420` byl vytvořen v 09:45:52 a skončil úspěšně v 09:46:01. Log vypsal v 09:45:59 UTC typ `workflow_dispatch`, aktéra `WolverineX-git`, ID běhu a čas UTC. [Ruční srovnávací běh](https://github.com/WolverineX-git/github-scheduler-diagnostic/actions/runs/47079261420)
- V 10:16 vracelo Actions API na výchozí větvi obou repozitářů `total_count: 0` pro událost `schedule`. V testovacím repozitáři od registrace uplynulo přes 30 minut a šest termínů od 09:50 do 10:15. V původním repozitáři od opětovné aktivace uplynulo přes 49 minut a deset termínů od 09:30 do 10:15. Všechny tři workflow byly stále `active`. GitHub Status hlásil Actions jako `operational` bez otevřeného incidentu. [Plánované běhy dashboardu](https://github.com/WolverineX-git/cilec-weather-dashboard/actions?query=event%3Aschedule) · [Plánované běhy srovnávacího workflow](https://github.com/WolverineX-git/github-scheduler-diagnostic/actions?query=event%3Aschedule)
- Stejný projev byl pozorován i v samostatném veřejném repozitáři bez aplikačního kódu. To oslabuje vysvětlení závadou specifickou pro dashboard. Oba repozitáře mají stejného vlastníka. Výsledky nerozlišují omezení účtu, problém služby ani zpoždění delší než pozorovací okno.

## Otevřené kontroly

- Úplné administrativní nastavení a případná omezení účtu vyžadují čtení s odpovídajícím oprávněním vlastníka. Administrativní politiky se v rámci kontroly neupravovaly.
- Zásady Actions v novém repozitáři rovněž vracejí `403 Resource not accessible by integration`. Kontrolní běh pod jiným účtem ani přístup k interním záznamům GitHubu zatím neproběhly.

## Podklady pro nezávislé review v ChatGPT

Prověřit, zda výsledky dvou veřejných repozitářů pod týmž účtem podporují závěr o chybějícím vytvoření běhů `schedule` ve sledovaných oknech. Posoudit, jak odlišit stav účtu od stavu služby. Ověřit interpretaci chyb `403` proti dokumentaci GitHubu. Zjištění zatím nepřiřazují potvrzenou příčinu incidentu.

Aplikační ani datový kód nebyl upraven. Nebyl zaveden externí plánovač ani placená služba.

## Záložní plánovač v1.0

- Vlastník uvedl, že GitHub Support uzavřel případ bez technického vyšetření bezplatného účtu. Nativní plán zůstává aktivní. Kontrola 3. prosince ve 22:04 UTC dál ukazovala nula událostí `schedule` u provozního workflow i v samostatném diagnostickém repozitáři.
- Interní dispatch je ověřený v diagnostickém repozitáři. Ruční rodič odeslal jediný REST dispatch pomocí interního `GITHUB_TOKEN` a odpověď obsahovala ID a HTML URL. Dítě doběhlo úspěšně s aktérem `github-actions[bot]` a událostí `workflow_dispatch`. Sonda dál nepokračovala a po ověření byla vypnuta. [Rodič sondy](https://github.com/WolverineX-git/github-scheduler-diagnostic/actions/runs/47213204358) · [Dítě sondy](https://github.com/WolverineX-git/github-scheduler-diagnostic/actions/runs/47213223755)
- Dokumentace GitHubu uvádí dostupnost Wait Timeru pro veřejné repozitáře. V provozním repozitáři integrace při vytvoření Environment vrátila HTTP 403 a čtecí dotaz na `fallback-scheduler` dosud vrací HTTP 404. Samotné čekání nebylo prakticky ověřené. [Wait Timer](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments#wait-timer)
- Lokální kandidát prošel 18 testy scheduleru, 51 testy kolektoru, frontendovými testy, `npm run check`, buildem a kontrolou YAML. Testy pokrývají limity, odmítnutí druhé aktivace, neplatný timer, návrat nativního plánu, manuální vypnutí, chybu API a souběh sběrů. Reálný Wait Timer, tři hodinové záložní aktualizace, jejich Pages deploy a provozní test zastavení čekají na konfiguraci a schválení nasazení.
- Read-only kontrola produkčního REST API pomocí stejného klienta načetla stáří snapshotu, poslední úspěšný Pages deploy `8268100701`, stav fronty a historii nativních běhů. Tento test používal oprávnění připojeného CLI. Přístup interního tokenu k ochranám produkčního Environment se ověří v preflightu prvního běhu.
- Pro nezávislé review ověřte, že preflight selže při neplatném Environment, nativní běhy mají zachovanou konkurenci a včasný STOP funguje při přerušení řetězce. Analýza návratu k nativnímu plánu má záměrně konzervativní 20minutovou toleranci. Postup aktivace, zastavení a rollbacku je v [provozní dokumentaci](../fallback-scheduler.md).

### Nasazení a zahájení zkušebního provozu 4. prosince 2026

- Vlastník schválil nasazení a nastavil Environment `fallback-scheduler`. REST potvrdil 15minutový Wait Timer a jediné pravidlo typu Branch pro `main`. Na `main` byl nasazen kandidát `fd7f77f`. V úvodním běhu po pushi sběr uložil snapshot a sestavil artefakt, ale GitHub přeskočil job Pages kvůli nepřímému přeskočenému jobu kontroly fallbacku. Oprava `707af4d` explicitně vyžaduje úspěch sběru a při dalším pushi byl Pages deploy úspěšný v 09:48:24 UTC. Archiv `3c5c0f1` i živý JSON uváděly poslední měření ČHMÚ Poděbrady −0,8 °C v 08:50 UTC. [První build](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47309515153) · [Opravný deploy](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47309816282)
- První ruční aktivace `47309550625` vznikla v 09:45:49 UTC. API vykázalo stav `waiting` a začátek timeru v 09:46:01 UTC. Kontrolní job začal v 10:01:03 UTC a v 10:01:14 UTC rozhodl `SKIP`, protože snapshot byl starý 13,3 minuty a poslední Pages deploy byl úspěšný. Vytvořil jediný další cyklus `47311946215`, který přešel do `waiting`. Absolutní konec okna je 21:45:49 UTC. [První testovací cyklus](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47309550625) · [Druhý testovací cyklus](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47311946215)
- Před zahájením testu přibyl jeden skutečný úspěšný nativní meteorologický běh. Kontrola prvního cyklu správně ponechala fallback v činnosti. Tři po sobě jdoucí záložní publikace a závěrečné zastavení v provozu zatím nejsou ověřené. [Nativní běh z 06:53 UTC](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47284912251)

## Závěrečný audit testu 4. prosince 2026

**Rozhodný stav 22:56:06 Europe/Prague.** Všechny časy v této části jsou v pražském čase.

**Fallback splnil publikační cíl.** Deset vyvolaných sběrů zapsalo deset konkrétních snapshotů a úspěšně nasadilo Pages. U všech deseti se čas a teplota posledního měření ČHMÚ Poděbrady v artefaktu Pages shodují s archivem přesně podle SHA z logu.

**Dvanáctihodinový provoz nebyl dokončen.** Cyklus 45 skončil před koncem testu s rozhodnutím `STOP` a chybovým stavem workflow, přibližně 40 minut před limitem 22:45:49. Cyklus 44 měl nakonec stav `success`, ale vytvoření i start cyklu 45 předcházely poslední aktualizaci jeho stavu. Pravděpodobný je souběh kontroly potomka s doznívajícím stavem předchůdce v REST API. Odpověď rozhodujícího API dotazu nebyla v logu zaznamenána, proto konkrétní vrácený stav nelze potvrdit. Ukončení nespustila obnova nativního plánu, časový limit ani ruční zásah.

Cyklus 44 [47422522878](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47422522878) vyvolal potomek v 22:05:10. Záznam předchůdce byl naposledy aktualizován v 22:05:20. Preflight cyklu 45 [47425066274](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47425066274) začal kontrolu v 22:05:19 a zalogoval `Continuation has no successful predecessor.` v 22:05:21. Po limitu neměl řetězec žádné běžící ani čekající položky a cyklus 46 nevznikl. Ruční zrušení živého čekajícího cyklu a ukončení přes přesný časový limit se v tomto běhu neověřily. Stav workflow v nastavení je nadále `active` a další řetězec vyžaduje nový uživatelský dispatch.

### Ověřené záložní publikace

| Cyklus a sběr | Vytvoření sběru | Zápis (dokončení kroku) | Pages (dokončení jobu) | Shodné poslední měření |
|---|---|---|---|---|
| 5 · [47319192561](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47319192561) → [47321565484](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47321565484) | 12:02:50 | 12:03:33 · [`9861238`](https://github.com/WolverineX-git/cilec-weather-dashboard/tree/9861238078009e229b11f19a48764e2ac0012414/data/history/chmi/observation) | [12:04:01](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47321565484/job/145002581052) · success | 11:50:00 · -0,6 °C |
| 9 · [47328608697](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47328608697) → [47330880360](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47330880360) | 13:04:33 | 13:04:59 · [`4536aba`](https://github.com/WolverineX-git/cilec-weather-dashboard/tree/4536aba90fb769246bb8eb896cbf60fa82aec6db/data/history/chmi/observation) | [13:05:27](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47330880360/job/145034193150) · success | 12:50:00 · -0,7 °C |
| 13 · [47338047907](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47338047907) → [47340485768](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47340485768) | 14:06:14 | 14:06:45 · [`9c64019`](https://github.com/WolverineX-git/cilec-weather-dashboard/tree/9c6401996bcbe4ebc2a9da920b547ce444ad99ff/data/history/chmi/observation) | [14:07:09](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47340485768/job/145067101300) · success | 13:50:00 · -0,7 °C |
| 17 · [47348066282](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47348066282) → [47350723807](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47350723807) | 15:08:07 | 15:08:50 · [`417327c`](https://github.com/WolverineX-git/cilec-weather-dashboard/tree/417327c1f3d3b50e367ad2a09f142420264871de/data/history/chmi/observation) | [15:09:18](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47350723807/job/145102681907) · success | 14:50:00 · -0,9 °C |
| 21 · [47358918174](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47358918174) → [47361734671](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47361734671) | 16:09:47 | 16:10:35 · [`e56061c`](https://github.com/WolverineX-git/cilec-weather-dashboard/tree/e56061c3115eedf486dee66074a6af220bffda31/data/history/chmi/observation) | [16:11:12](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47361734671/job/145141476820) · success | 15:50:00 · -1,1 °C |
| 25 · [47370399060](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47370399060) → [47373257341](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47373257341) | 17:12:05 | 17:12:39 · [`11a22b2`](https://github.com/WolverineX-git/cilec-weather-dashboard/tree/11a22b2e811fc11628edddcd617b9e008b6edf54/data/history/chmi/observation) | [17:13:06](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47373257341/job/145182007718) · success | 16:50:00 · -1,3 °C |
| 30 · [47384733144](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47384733144) → [47387544543](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47387544543) | 18:29:27 | 18:29:59 · [`7ae66f1`](https://github.com/WolverineX-git/cilec-weather-dashboard/tree/7ae66f16328322300865d3bb7ec2d3782fe59e4a/data/history/chmi/observation) | [18:30:27](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47387544543/job/145232269129) · success | 17:50:00 · -1,3 °C |
| 34 · [47395787505](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47395787505) → [47398542490](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47398542490) | 19:30:58 | 19:31:35 · [`e914285`](https://github.com/WolverineX-git/cilec-weather-dashboard/tree/e914285ed4c002ead908c39a5bee3b536501bda4/data/history/chmi/observation) | [19:32:02](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47398542490/job/145270961477) · success | 18:50:00 · -1,4 °C |
| 38 · [47406712750](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47406712750) → [47409404261](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47409404261) | 20:32:44 | 20:33:19 · [`fb31dee`](https://github.com/WolverineX-git/cilec-weather-dashboard/tree/fb31dee5b20c3d3b241ecee5ddab5dafc862a23b/data/history/chmi/observation) | [20:33:45](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47409404261/job/145309033571) · success | 19:50:00 · -1,4 °C |
| 42 · [47417321859](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47417321859) → [47419934982](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47419934982) | 21:34:20 | 21:34:50 · [`9f5e01a`](https://github.com/WolverineX-git/cilec-weather-dashboard/tree/9f5e01aa1ac8e85238774589d5edc33ae5981ddc/data/history/chmi/observation) | [21:35:12](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47419934982/job/145345871821) · success | 20:50:00 · -1,6 °C |

Po sobě jdoucí první tři publikace skončily v 12:04:01, 13:05:27 a 14:07:09 (odstupy 61 min 26 s a 61 min 42 s). Mezi šestou a sedmou záložní publikací proběhlo také nativní nasazení v 17:22:11. V rámci meteorologické fronty se intervaly skutečného sběru nepřekrývaly.

Živý JSON byl při kontrole bajtově shodný s artefaktem poslední záložní publikace. Data vygenerována ve 21:34:45. Všech sedm zdrojů hlásilo `ok`. Archiv a web mají poslední měření **20:50:00, −1,6 °C**. Stáří vygenerovaných dat k rozhodnému času bylo 81 min 21 s, stáří posledního měření 126 min 06 s. [Živý JSON](https://wolverinex-git.github.io/cilec-weather-dashboard/data/dashboard.json)

### Samostatné ověření nativního plánovače

**Verdikt: částečně obnoven.** GitHub vytvořil dva skutečné meteorologické běhy `schedule` a oba úspěšně uložily a zveřejnily data. Jeden spadá do 20minutové tolerance konfigurace. Podmínka tří po sobě jdoucích úspěšných hodin splněna nebyla a od 17:21:21 do konce kontroly nevznikl další meteorologický běh `schedule`. Fallback proto správně nepřešel zpět k nativnímu plánu kvůli těmto jednotlivým běhům.

Stránkovaný REST výpis zahrnoval všechny commity na `main` od místní půlnoci. `weather.yml` měl v obou skutečně spuštěných revizích cron `36 * * * *`. U obou diagnostik byl ve skutečně použitých revizích cron `*/5 * * * *`. Historie workflow souborů a metadata aktivace neukazují vypnutí nebo změnu cronu v kontrolovaném okně. Hlavní diagnostika byla znovu povolena před začátkem okna, 3. prosince v 10:27:31. GitHub ve výpisu nevrací původní nominální čas, proto je každý běh přiřazený k nejbližšímu předchozímu termínu. U běhu mimo toleranci je přiřazení pouze odhad.

| Termín weather.yml | Vytvoření / start workflow / start sběru | Zpoždění vytvoření | Běh a výsledek | Zápis a deploy |
|---|---|---|---|---|
| 00:36 | — | — | Chybí zaznamenaný běh | — |
| 01:36 | — | — | Chybí zaznamenaný běh | — |
| 02:36 | — | — | Chybí zaznamenaný běh | — |
| 03:36 | — | — | Chybí zaznamenaný běh | — |
| 04:36 | — | — | Chybí zaznamenaný běh | — |
| 05:36 | — | — | Chybí zaznamenaný běh | — |
| 06:36 | — | — | Chybí zaznamenaný běh | — |
| 07:36 | 07:53:52 / 07:53:52 / 07:53:55 | 17 min 52 s | [47284912251](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47284912251) · completed/success | [`d093146`](https://github.com/WolverineX-git/cilec-weather-dashboard/tree/d093146bcff89553d1b686e0905260b42391e305/data/history/chmi/observation) v 07:54:13 · Pages [07:54:39](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47284912251/job/144879350727) success |
| 08:36 | — | — | Chybí zaznamenaný běh | — |
| 09:36 | — | — | Chybí zaznamenaný běh | — |
| 10:36 | — | — | Chybí zaznamenaný běh | — |
| 11:36 | — | — | Chybí zaznamenaný běh | — |
| 12:36 | — | — | Chybí zaznamenaný běh | — |
| 13:36 | — | — | Chybí zaznamenaný běh | — |
| 14:36 | — | — | Chybí zaznamenaný běh | — |
| 15:36 | — | — | Chybí zaznamenaný běh | — |
| 16:36 | 17:21:21 / 17:21:21 / 17:21:27 | 45 min 21 s · mimo toleranci | [47374990503](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47374990503) · completed/success | [`4b940e4`](https://github.com/WolverineX-git/cilec-weather-dashboard/tree/4b940e4c19869f3db8c38f65d1ef3de382f34006/data/history/chmi/observation) v 17:21:43 · Pages [17:22:11](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47374990503/job/145187959186) success |
| 17:36 | — | — | Chybí zaznamenaný běh | — |
| 18:36 | — | — | Chybí zaznamenaný běh | — |
| 19:36 | — | — | Chybí zaznamenaný běh | — |
| 20:36 | — | — | Chybí zaznamenaný běh | — |
| 21:36 | — | — | Chybí zaznamenaný běh | — |
| 22:36 | — | — | Chybí zaznamenaný běh | — |

Vedle nativních běhů evidoval `weather.yml` deset `workflow_dispatch` s původem `fallback_scheduler/<id>`, dva `push` a žádný ruční `workflow_dispatch`. První push zapsal archiv a přeskočil Pages. Druhý push po opravě úspěšně publikoval. [Všechny běhy weather.yml](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/workflows/weather.yml)

| Diagnostika | Očekávané termíny | Zaznamenané / úspěšné | Běhy vytvořené v místním čase | Termíny bez záznamu (odhad) |
|---|---:|---:|---|---|
| Hlavní `scheduler-test.yml` | 276 | 2 / 2 | 07:59:18 [47285585203](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47285585203), 16:46:37 [47368545860](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47368545860) | 274 (00:00–07:50, 08:00–16:40, 16:50–22:55) |
| Samostatný `scheduler-test.yml` | 276 | 2 / 2 | 08:01:40 [47285908690](https://github.com/WolverineX-git/github-scheduler-diagnostic/actions/runs/47285908690), 16:51:46 [47369496834](https://github.com/WolverineX-git/github-scheduler-diagnostic/actions/runs/47369496834) | 274 (00:00–07:55, 08:05–16:45, 16:55–22:55) |

Obě diagnostiky měly po dvou úspěšných bězích z celkem 276 očekávaných termínů (0,72 %). Úspěšnost již vytvořených běhů byla 2/2 v každém repozitáři. Druhý běh v každém workflow je nový oproti rannímu pozorování. Ani jedna diagnostika v závěru okna nevytvářela pravidelné běhy.

**Doporučení pro návrat.** Nativní plán ponechat aktivní a jako jediný provozní mechanismus jej použít až po doložení tří navazujících úspěšných termínů v toleranci, včetně zápisu a Pages. Pokud je předtím potřeba spolehlivá hodinová automatizace, další variantou k otestování jsou Cloudflare Workers s Cron Triggerem. Závěrečná kontrola nespustila další sběr ani test.

### Evidence všech cyklů fallbacku

Kde log uvádí `unknown`, daný údaj ještě nebyl načten. Rozhodnutí `SKIP` nastalo 33× pro čerstvý snapshot a 1× pro obsazenou frontu, `DISPATCH` 10× a `STOP` 1×. Žádný cyklus nezalogoval `ERROR`.

| Cyklus | Run | Vytvoření | Čas kontroly | Rozhodnutí | Důvod | Stáří snapshotu |
|---:|---|---|---|---|---|---|
| 1 | [47309550625](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47309550625) | 10:45:49 | 11:01:10 | SKIP | Čerstvý snapshot. | 13.3 min |
| 2 | [47311946215](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47311946215) | 11:01:14 | 11:16:30 | SKIP | Čerstvý snapshot. | 28.7 min |
| 3 | [47314375305](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47314375305) | 11:16:35 | 11:31:54 | SKIP | Čerstvý snapshot. | 44.1 min |
| 4 | [47316808712](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47316808712) | 11:32:00 | 11:47:20 | SKIP | Čerstvý snapshot. | 59.5 min |
| 5 | [47319192561](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47319192561) | 11:47:24 | 12:02:42 | DISPATCH | Stáří nad 60 minut. | 74.9 min |
| 6 | [47321570170](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47321570170) | 12:02:52 | 12:18:09 | SKIP | Čerstvý snapshot. | 14.6 min |
| 7 | [47323978230](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47323978230) | 12:18:13 | 12:33:37 | SKIP | Čerstvý snapshot. | 30.1 min |
| 8 | [47326313784](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47326313784) | 12:33:43 | 12:49:08 | SKIP | Čerstvý snapshot. | 45.6 min |
| 9 | [47328608697](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47328608697) | 12:49:12 | 13:04:27 | DISPATCH | Stáří nad 60 minut. | 60.9 min |
| 10 | [47330883579](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47330883579) | 13:04:34 | 13:19:59 | SKIP | Existující běh ve frontě. | 15.0 min |
| 11 | [47333264608](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47333264608) | 13:20:04 | 13:35:21 | SKIP | Čerstvý snapshot. | 30.4 min |
| 12 | [47335649122](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47335649122) | 13:35:26 | 13:50:46 | SKIP | Čerstvý snapshot. | 45.8 min |
| 13 | [47338047907](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47338047907) | 13:50:50 | 14:06:07 | DISPATCH | Stáří nad 60 minut. | 61.2 min |
| 14 | [47340490139](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47340490139) | 14:06:16 | 14:21:34 | SKIP | Čerstvý snapshot. | 14.9 min |
| 15 | [47342992077](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47342992077) | 14:21:40 | 14:36:58 | SKIP | Čerstvý snapshot. | 30.2 min |
| 16 | [47345527448](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47345527448) | 14:37:05 | 14:52:25 | SKIP | Čerstvý snapshot. | 45.7 min |
| 17 | [47348066282](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47348066282) | 14:52:30 | 15:07:58 | DISPATCH | Stáří nad 60 minut. | 61.3 min |
| 18 | [47350728074](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47350728074) | 15:08:08 | 15:23:28 | SKIP | Čerstvý snapshot. | 14.7 min |
| 19 | [47353437432](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47353437432) | 15:23:32 | 15:38:51 | SKIP | Čerstvý snapshot. | 30.1 min |
| 20 | [47356171830](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47356171830) | 15:38:57 | 15:54:17 | SKIP | Čerstvý snapshot. | 45.5 min |
| 21 | [47358918174](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47358918174) | 15:54:24 | 16:09:40 | DISPATCH | Stáří nad 60 minut. | 60.9 min |
| 22 | [47361739979](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47361739979) | 16:09:49 | 16:25:48 | SKIP | Čerstvý snapshot. | 15.3 min |
| 23 | [47364739717](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47364739717) | 16:25:53 | 16:41:12 | SKIP | Čerstvý snapshot. | 30.7 min |
| 24 | [47367569888](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47367569888) | 16:41:18 | 16:56:35 | SKIP | Čerstvý snapshot. | 46.1 min |
| 25 | [47370399060](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47370399060) | 16:56:39 | 17:11:57 | DISPATCH | Stáří nad 60 minut. | 61.4 min |
| 26 | [47373263455](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47373263455) | 17:12:07 | 17:27:36 | SKIP | Čerstvý snapshot. | 5.9 min |
| 27 | [47376183823](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47376183823) | 17:27:41 | 17:43:01 | SKIP | Čerstvý snapshot. | 21.3 min |
| 28 | [47379086769](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47379086769) | 17:43:07 | 17:58:25 | SKIP | Čerstvý snapshot. | 36.7 min |
| 29 | [47381893806](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47381893806) | 17:58:31 | 18:13:52 | SKIP | Čerstvý snapshot. | 52.2 min |
| 30 | [47384733144](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47384733144) | 18:13:57 | 18:29:18 | DISPATCH | Stáří nad 60 minut. | 67.6 min |
| 31 | [47387549521](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47387549521) | 18:29:29 | 18:44:46 | SKIP | Čerstvý snapshot. | 14.8 min |
| 32 | [47390304982](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47390304982) | 18:44:50 | 19:00:08 | SKIP | Čerstvý snapshot. | 30.2 min |
| 33 | [47393022471](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47393022471) | 19:00:12 | 19:15:30 | SKIP | Čerstvý snapshot. | 45.6 min |
| 34 | [47395787505](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47395787505) | 19:15:35 | 19:30:52 | DISPATCH | Stáří nad 60 minut. | 60.9 min |
| 35 | [47398546619](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47398546619) | 19:30:59 | 19:46:24 | SKIP | Čerstvý snapshot. | 14.9 min |
| 36 | [47401285296](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47401285296) | 19:46:31 | 20:01:50 | SKIP | Čerstvý snapshot. | 30.3 min |
| 37 | [47403977694](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47403977694) | 20:01:54 | 20:17:12 | SKIP | Čerstvý snapshot. | 45.7 min |
| 38 | [47406712750](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47406712750) | 20:17:17 | 20:32:39 | DISPATCH | Stáří nad 60 minut. | 61.1 min |
| 39 | [47409408716](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47409408716) | 20:32:46 | 20:48:05 | SKIP | Čerstvý snapshot. | 14.8 min |
| 40 | [47412063879](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47412063879) | 20:48:11 | 21:03:28 | SKIP | Čerstvý snapshot. | 30.2 min |
| 41 | [47414661432](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47414661432) | 21:03:32 | 21:18:54 | SKIP | Čerstvý snapshot. | 45.6 min |
| 42 | [47417321859](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47417321859) | 21:18:58 | 21:34:15 | DISPATCH | Stáří nad 60 minut. | 61.0 min |
| 43 | [47419938824](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47419938824) | 21:34:21 | 21:49:37 | SKIP | Čerstvý snapshot. | 14.8 min |
| 44 | [47422522878](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47422522878) | 21:49:43 | 22:05:02 | SKIP | Čerstvý snapshot. | 30.2 min |
| 45 | [47425066274](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47425066274) | 22:05:10 | 22:05:19 | STOP | Předchůdce nebyl při kontrole potvrzen jako úspěšný. | unknown |

## Fallback Scheduler v1.1 · 5. prosince 2026

### Analýza ukončení cyklu 45

| Událost (UTC) | Zjištění |
|---|---|
| 21:05:10 | Cyklus 44 zalogoval odkaz na právě vytvořený cyklus 45. |
| 21:05:13 | Kontrolní job cyklu 44 skončil úspěšně. |
| 21:05:16 | Začal preflight cyklu 45. |
| 21:05:20 | Konečný záznam cyklu 44 v REST má `updated_at` a stav `completed/success`. |
| 21:05:21 | Preflight cyklu 45 zalogoval `Continuation has no successful predecessor.` |

Metadata REST potvrzují stejný workflow, větev, aktéra, pořadí, pokus a očekávané návazné názvy. Zdroj v1.0 vyhodnotil jedním dotazem identitu i `conclusion == success` a společná odmítací větev nevypsala čtené hodnoty. Časová osa proto silně podporuje hypotézu nedokončeného nebo dočasně neaktuálního stavu. Konkrétní původní odpověď API chybí. [Cyklus 44](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47422522878) · [Cyklus 45](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/runs/47425066274)

### Oprava a podklady pro nezávislé review

- Identita předchůdce se ověřuje odděleně. Nedokončený nebo nejednoznačný stav a přechodné chyby čtení mají 5sekundový interval a maximálně 60 sekund, zkrácených absolutním koncem testu. Vyšší `Retry-After` se dodrží v dostupném rozpočtu. Terminální neúspěch už nečeká.
- Při nejasném výsledku POST lze běh nejvýše 15 sekund dohledat podle jednoznačného názvu a identity interního aktéra. Ani při chybě se znovu neposílá. Fronty, ochrana proti duplicitám, Wait Timer a opětovná kontrola uvnitř fronty sběru zůstávají. Úmyslný `STOP` končí bez chyby a bez dalšího dispatch.
- Konfigurace v1.1 povoluje 24 hodin a nejvýše 96 cyklů. Absolutní čas má přednost. Nativní cron `:36` zůstal beze změny. Dnešní API znovu potvrdilo skutečné nativní běhy v 00:29, 05:42 a 15:40 pražského času, bez tří navazujících hodin. [Historie plánovaných běhů](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/workflows/weather.yml?query=event%3Aschedule)
- Lokální testy pokrývají čtení nedokončeného i zpožděného stavu, skutečné selhání předchůdce, časový strop, 429/503, nejednoznačný POST, duplicitního potomka, ruční stop, návrat nativního plánu a souběh sběrů. Živý 24hodinový úspěch a skutečné chování při výpadku infrastruktury vyhodnotí až druhý test. [Aktivace a rollback](../fallback-scheduler.md)
