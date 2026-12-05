# GitHub Fallback Scheduler v1.1

Dočasný test pro INC-001. GitHub Actions kontroluje stav každých přibližně 15 minut a při stáří snapshotu nad 60 minut může vyvolat stávající sběr. Jedna uživatelská aktivace povolí nejvýše 96 cyklů v absolutním okně 24 hodin. Nativní cron `36 * * * *` a ruční sběr jsou dostupné dál.

## Konfigurace Environment

Vlastník repozitáře nastaví [Settings → Environments](https://github.com/WolverineX-git/cilec-weather-dashboard/settings/environments).

1. Vytvoří Environment `fallback-scheduler`.
2. Zapne **Wait timer**, zadá **15** minut a uloží.
3. V **Deployment branches and tags** vybere **Selected branches and tags** a přidá jediné pravidlo typu **Branch** pro přesné jméno `main`.
4. Pokud nastavení nabízí zákaz obcházení pravidel administrátory, zapne ho. Environment pro tento workflow potřebuje pouze časovač a omezení větve.

Pro readback použijte:

```sh
repo=WolverineX-git/cilec-weather-dashboard
gh api "repos/$repo/environments/fallback-scheduler" \
  --jq '{protection_rules, deployment_branch_policy}'
gh api "repos/$repo/environments/fallback-scheduler/deployment-branch-policies" \
  --jq '[.branch_policies[] | {name,type}]'
```

Očekává se `wait_timer: 15`, vlastní pravidla větví a jediná položka `{"name":"main","type":"branch"}`. Veřejné repozitáře mají Wait Timer i na tarifu GitHub Free a čekání timeru se neúčtuje jako čas runneru. Interní token může vyvolat `workflow_dispatch` a Actions pro tyto požadavky uplatňuje své limity. [Deployment protection rules](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments#wait-timer) · [GITHUB_TOKEN](https://docs.github.com/en/actions/concepts/security/github_token) · [Limity Actions](https://docs.github.com/en/actions/reference/limits) · [Podmínky GitHub Actions](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features#actions)

## Aktivace a kontrola

Po schválení a nasazení na `main` spustí oprávněný uživatel workflow jednou. Všechny vstupy ponechá prázdné.

```sh
gh workflow run fallback-scheduler.yml -R WolverineX-git/cilec-weather-dashboard --ref main
```

- První cyklus odvozuje identitu a čas ukončení z ID a času vytvoření uživatelského běhu. Další cyklus přijme pouze od `github-actions[bot]`, se správnou identitou předchůdce a číslem v pořadí. Úspěch potvrzuje až kombinace `status=completed` a `conclusion=success`. Workflow má vlastní frontu. Nová aktivace v již přijatém 24hodinovém okně končí bez sběru. Opakování starého běhu přes **Re-run jobs** není nová aktivace. U dřívější aktivace je dokladem o přijetí vstup kontrolního jobu do Environment. Úmyslně zamítnutá aktivace tedy nezíská zámek jen proto, že její preflight úspěšně zalogoval `STOP`.
- Preflight ověřuje konfiguraci Environment před vstupem do čekání. Po uvolnění jobu kontroluje znovu nastavení i skutečnou dobu od preflightu. Čekání zajišťuje GitHub Environment. Nejvýše 96 cyklů znamená nejvýše 192 krátkých jobů plánovače na standardních GitHub-hosted runnerech. Řetězec slouží omezenému testu publikace tohoto dashboardu.
- Stáří se počítá z času commitu aktuální špičky `weather-data`. Stav Pages zahrnuje nejnovější stav nasazení a poslední nalezené úspěšné nasazení. Čerstvý snapshot, existující sběr nebo chybějící ověřitelné údaje vyvolají vynechání či ukončení. Hodnota nad 90 minut je v logu označená. Může nastat při zpoždění GitHubu, nedostupných datech nebo selhání sběru.
- Plánovač a sběr mají různé concurrency skupiny. Sběr v původní skupině navíc používá frontu `queue: max`, aby nový fallback nerušil čekající nativní běh. Záložní požadavek je ve skutečnosti `workflow_dispatch` s názvem `fallback_scheduler/<id>`. Jakmile dostane místo ve frontě, ověří stáří znovu a uvolní frontu při čerstvém snapshotu nebo jiném čekajícím sběru.
- Tři úspěšné běhy skutečné události `schedule` v po sobě jdoucích termínech na `:36` UTC plánovač zastaví. REST API vrací čas vytvoření běhu, proto se přiřazuje pouze běh vytvořený v prvních 20 minutách daného termínu. Mezery, vícenásobné či neúspěšné běhy a opakované pokusy nejsou započtené. Souhrn obsahuje odpovídající run IDs.
- GitHub Actions log a Job Summary obsahují rozhodnutí, důvod, čas, stáří a stav Pages, stav nativního plánu a zbývající čas. REST dispatch vrací ID a URL běhu. Čtení krátce opakujeme u přechodných chyb. Při nejasném výsledku POST se až 15 sekund ověřuje, zda GitHub vytvořil právě jeden odpovídající běh podle názvu, větve, události a aktéra. Bez jednoznačné shody se řetězec ukončí s chybou. POST se odešle nejvýše jednou.

### Potvrzení předchůdce a konce řetězce

V testu v1.0 začal cyklus 45 své ověřování dříve, než API naposledy aktualizovalo stav úspěšného cyklu 44. Skutečná odpověď tehdejšího dotazu v logu chybí. Ve v1.1 se při nedokončeném běhu, dosud nevyplněném výsledku nebo přechodné chybě čtení stav kontroluje znovu po pěti sekundách, celkem nejvýše 60 sekund. Delší platný `Retry-After` má přednost, pokud se vejde do rozpočtu. Absolutní konec testu zkracuje i tuto lhůtu. Konečné selhání nebo neověřený stav na konci rozpočtu znamená `STOP` bez dalšího volání dispatch. Job Summary zaznamená ID předchůdce, poslední dostupný stav a počet opakovaných kontrol. Čekání mezi cykly zajišťuje výhradně Environment.

Plánovaný konec, ukončení po návratu nativního plánu a bezpečnostní ukončení vydají `STOP` bez neúspěšného statusu workflow. Chyby API bez ověřitelného výsledku zůstávají viditelné jako `ERROR`. Při ukončení z důvodu času nebo počtu cyklů se případný ID již vyvolaného sběru zachová v logu.

### Přijetí testu

V [bězích fallbacku](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/workflows/fallback-scheduler.yml) ověřte stav **Waiting** a nejméně 15 minut mezi úspěšným preflightem a kontrolou. Doložte tři po sobě jdoucí záložní běhy přibližně po hodině. U každého uložte ID plánovače, ID meteorologického běhu, SHA zápisu na `weather-data`, výsledek deploy jobu a shodu nejnovějšího měření se [živým JSON](https://wolverinex-git.github.io/cilec-weather-dashboard/data/dashboard.json).

Po automatickém konci potvrďte absenci dalšího cyklu. Vyúčtujte úspěšné a neúspěšné cykly, součet opakovaných ověření, nativní a záložní publikace, vynechané kontroly podle důvodu, min./průměr/max. odstup mezi publikacemi, maximální zaznamenané stáří snapshotu, duplicitní a souběžné sběry a důvod ukončení. Metriky nativních běhů čtěte zvlášť pro produkční počasí a oba diagnostické workflow. Ukončení před limitem je očekávané po doloženém návratu nativního plánu. Předčasné ukončení z jiného důvodu zůstává nesplněným kritériem i při úspěšném statusu posledního cyklu. Ruční stop se ověřuje samostatně při čekání v Environment. Pokud se obnoví nativní běhy dřív, záznam potvrzuje ochranný návrat k nativnímu plánu. Kritérium tří záložních aktualizací tím zůstává samostatně neověřené.

## Ruční zastavení a rollback

1. V [Actions → Weather fallback scheduler](https://github.com/WolverineX-git/cilec-weather-dashboard/actions/workflows/fallback-scheduler.yml) zvolte **Disable workflow**. Lze použít také `gh workflow disable fallback-scheduler.yml -R WolverineX-git/cilec-weather-dashboard`.
2. Zrušte čekající a běžící fallback runs příkazem `gh run cancel RUN_ID -R WolverineX-git/cilec-weather-dashboard`. Podle potřeby zrušte také už vyvolaný běh s názvem `fallback_scheduler/<id>`. Běhy typu `schedule` ponechte. Zastavení nemůže vzít zpět již zpracovaný API požadavek. Záložní sběr znovu kontroluje stav scheduleru před spuštěním.
3. Pro návrat na předchozí verzi revertujte commit v1.1 na `main` se zastaveným řetězcem. Pro úplné odstranění fallbacku revertujte i původní implementaci po kontrole návazných úprav workflow. Následně lze odstranit Environment `fallback-scheduler`. Rollback nevrací archiv měření ani zveřejněná data.
4. Pokud Wait Timer v provozním repozitáři neprojde ověřením nebo test nedosáhne akceptačních kritérií, vypněte fallback. Další variantou k posouzení je Cloudflare Workers s Cron Triggerem.

Pokud GitHub kvůli změně pravidel drží už čekající job déle, absolutní limit ověří při jeho uvolnění. Čekající job lze odstranit ihned ručním zrušením.
