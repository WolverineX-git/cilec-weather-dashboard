# ADR 0003: Trvalý stav automatizace na samostatné datové větvi

Stav: připraveno; aktivace až po budoucím propojení s GitHubem. Retenci a pořadí validací pro MVP 1.1 doplňují ADR 0004 a 0005.

## Kontext

GitHub Actions runner je dočasný. Bez trvalého stavu by se ztratily dříve získané předpovědi i poslední dobrá data poskytovatele. Běžný cache nebo krátkodobý workflow artifact není spolehlivým dlouhodobým archivem. Hodinové commity velkých JSON by rychle zvětšovaly zdrojovou historii.

## Rozhodnutí

Adresář `data/` se ukládá do samostatné větve `weather-data`. Větev obsahuje jediný aktuální root snapshot commit, který se nahrazuje s `--force-with-lease`. Komprimované forecast soubory uvnitř snapshotu zachovávají jednotlivé běhy po dobu konfigurované retence, od MVP 1.1 nejméně 365 dnů. Zdrojová větev `main` se při sběru nemění.

Cron běží v 17. minutě každé hodiny a podporuje ruční spuštění. Jedna concurrency skupina serializuje všechny běhy. Workflow sestavuje web a uchovává build artifact; vlastní nasazení na Pages vyžaduje `ENABLE_PAGES_DEPLOY=true`.

## Důsledky

Není nutná vlastní databáze nebo placené úložiště. Přepis snapshot větve je záměrný a musí být povolen jen pro tuto datovou větev. Ztracená datová větev není obnovitelná ze zdrojové historie; pro dlouhodobou retenci je potřeba zálohování nebo jiné úložiště. Akce může být opožděna a nesmí se prezentovat jako přesně hodinová garance. Připravený workflow nyní nevytváří vzdálený repozitář ani nic nezveřejňuje.
