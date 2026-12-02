# Kontrola GitHub Actions pro MVP 1.1

Ověřeno **2. 12. 2026** proti lokálnímu workflow a oficiální dokumentaci GitHubu. Bez vzdáleného repozitáře nebyl spuštěn GitHub runner, nepoužil se skutečný `GITHUB_TOKEN` a nebyla provedena publikace. Níže jsou oddělené výsledky lokální simulace a předpoklady provozu.

## Výsledek kontroly

| Oblast | Nález původní verze | MVP 1.1 a ověření |
|---|---|---|
| Plán a ruční spuštění | Cron `17 * * * *`, `workflow_dispatch` existovaly. | Zachováno; YAML parsován, cron a ruční trigger ověřeny. |
| Souběh | Společná concurrency skupina již byla správně nastavená. | Zachováno, `cancel-in-progress=false`; zápis dále chrání SHA lease. |
| Datová větev | Root snapshot a samostatný index byly správné. | Zachováno. Lokálně ověřen jediný root commit a idempotence beze změny dat. |
| Obnova stavu | Rozbalení přes seed data mohlo ponechat soubory už odstraněné retencí. | Před obnovou se vyčistí jen ověřená cesta checkoutu `data/`; přesný snapshot staré soubory neoživí. |
| Chyba buildu | Nové snímky se ukládaly až po buildu, a tak se mohly ztratit. | Validovaný meteorologický stav se uloží před frontendovými kontrolami; build error nenastartuje deploy. |
| Výpadek jednoho zdroje | Kolektor zachovával cache a pokračoval ostatními. | Zachováno; stav, stáří a úplnost jsou samostatná metadata. |
| Výpadek všech zdrojů | Cache mohla umožnit nový build i při úplném výpadku. | Produkční guard odmítne stav bez jediného úspěšného zdroje s teplotou; poslední publikovaná verze se nepřepíše. |
| Demo a smíšená data | Nebyl explicitní produkční guard. | Vyžaduje se `mode=production` na dokumentu i zdrojích, kontrolují se označené záznamy. Demo/neoznačené/smíšené vstupy neprojdou. |
| Demo ve veřejných souborech | Astro běžně kopíruje celý `public/`. | Po validaci se odstraní pouze generovaný `dist/demo`; před uploadem se kontroluje produkční JSON znovu. |
| Oprávnění | Výchozí čtení, zápis obsahu ve sběrném jobu, samostatný Pages job. | Zachováno. Žádný PAT, žádný klíč frontendu; nejsou přidána administrátorská oprávnění. |
| Ruční běh na jiné větvi | Mohl použít nezkontrolovaný kód pro provozní větev. | Sběr s trvalým zápisem i deploy jsou omezeny na výchozí větev repozitáře. |
| Publikace | Již existovala brána `ENABLE_PAGES_DEPLOY`. | Zůstává vypnutá bez hodnoty `true`; tato iterace ji nikde nenastavuje. |
| Přenos artefaktů | Každý hodinový běh ukládal sedmidenní review artifact. | Review artifact se ukládá při ručním/push běhu, nikoli při každém cronu. Pages artifact vzniká jen při opt-in nasazení. |

Použité `checkout@v7`, `setup-node@v7`, `setup-python@v7` a `upload-artifact@v7` byly potvrzeny v příkladech jejich [oficiálních repozitářů](https://github.com/actions/checkout), [setup-node](https://github.com/actions/setup-node), [setup-python](https://github.com/actions/setup-python) a [upload-artifact](https://github.com/actions/upload-artifact). Odkazy s hlavní verzí jsou aktualizovatelné tagy; pro přísnější dodavatelskou kontrolu je vhodné po review připnout ověřené commit SHA a pravidelně je aktualizovat.

## Lokální simulace

Prošlo pět automatických testů `tests/production-guard.test.mjs`: produkční vstup; odmítnutí demo/smíšených/neoznačených dat; úplný výpadek při zachované cache; odstranění pouze demonstračního podstromu generovaného artefaktu. Znovu se spouštějí přes `npm test`.

YAML byl parsován knihovnou `yaml` a všech **10 shellových bloků** prošlo `bash -n` v Git Bash. Tím se ověřuje syntaxe, nikoli dostupnost cloudových oprávnění.

V samostatném lokálním testovacím adresáři `.qa/weather-state-simulation/` byl vytvořen dočasný pracovní i bare Git repozitář. Bez síťových požadavků byly ověřeny:

1. Zdrojový `main` zůstává na stejném commitu.
2. Opakované uložení identického stromu používá stejný snapshot.
3. Datová větev obsahuje jeden root commit a zachovává původní komprimovaný archiv.
4. Nová předpověď uložená před simulovanou chybou frontendu zůstane obnovitelná a marker poslední publikované verze se nezmění.
5. Přesná obnova nevzkřísí soubor odstraněný z uloženého stavu.
6. Souběžný zapisovatel se starým očekávaným SHA je odmítnut přes `--force-with-lease`.

Simulace se týká Git mechanismu na lokálním souborovém transportu; nesimuluje GitHub oprávnění, ochrany větví, síťové výpadky, skutečné Pages nasazení ani chování GitHub garbage collection.

## Prostředky, limity a provozní odhad

Hodinový sběr představuje přibližně **720 běhů za 30 dnů / 8 760 za rok**. Pokud sběr, instalace, testy a build v součtu zaberou 2–4 účtované minuty na běh, jde o **1 440–2 880 minut za měsíc**; jde o plánovací odhad, ne o měření GitHub runneru. Samostatný Pages deploy může přidat další účtovaný čas.

[GitHub aktuálně](https://docs.github.com/en/billing/concepts/product-billing/github-actions) uvádí standardní runnery veřejných repozitářů jako bezplatné; větší runnery jsou placené. U neveřejných repozitářů se spotřeba odečítá z prostředků tarifu. Současná [tabulka limitů](https://docs.github.com/en/actions/reference/limits) uvádí pro GitHub Free prostředky v hodnotě **12 USD**, **500 MB** artifact storage a **10 GB** cache. Starší univerzální tvrzení „2 000 minut zdarma“ není dostatečný popis současného účtování. Při ilustrační sazbě standardního Linux runneru 0,006 USD/min z oficiálního příkladu představuje výše uvedený rozsah 8,64–17,28 USD spotřeby před odečtením prostředků tarifu; skutečný tarif, runner a ceny se musí ověřit při aktivaci. Žádné placené prostředky nebyly zřízeny.

Pravidelný cron bez zapnutého Pages neukládá build artifact. Ruční review artifact má sedmidenní retenci; při 1–3 MB za jeden build je sedm ručních buildů týdně přibližně 7–21 MB. Pokud by se místo toho ukládal artifact každou hodinu, 168 uchovaných buildů by znamenalo přibližně 168–504 MB a rychle by spotřebovalo bezplatný prostor. Při aktivním Pages se uplatní vlastní krátkodobý Pages artifact a jeho limity. Vstupní archiv se neukládá jako Actions artifact ani cache; jeho růst je popsán v [retenční analýze](retention.md).

Root snapshot omezuje historii dosažitelnou z provozní větve; **nezaručuje okamžité uvolnění nedosažitelných objektů na GitHubu**. Každý nový runner také stahuje aktuální archiv, takže roční retence zvyšuje přenos a přípravu. Objem je nutné sledovat i tehdy, když jednotlivé soubory zůstávají malé.

## Otevřená ověření před aktivací

Cron může být opožděn nebo vynechán a ve veřejném neaktivním repozitáři pozastaven; [oficiální pravidla](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) uvádějí kontrolu aktivity po 60 dnech. Nelze slibovat přesnou aktualizaci každou hodinu.

Po budoucím připojení k GitHubu je nutné zkontrolovat `contents:write` pro `weather-data`, pravidla větve, budget/storage, skutečný identifikační User-Agent MET, licenční způsobilost a oprávnění Pages. Nasazovací job musí projít až po explicitním rozhodnutí uživatele a nastavení `ENABLE_PAGES_DEPLOY=true`. V této iteraci se větev `feature/mvp-1.1` neslučuje a nic se nezveřejňuje.
