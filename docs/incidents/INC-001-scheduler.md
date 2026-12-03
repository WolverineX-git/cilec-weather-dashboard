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
