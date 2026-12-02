# Konsenzus modelů a demonstrační režim v MVP 1.1

## Výběr modelů

Konsenzus je nevažovaný popis dostupných modelových hodnot, nikoli statistický interval spolehlivosti nebo stavební doporučení. Zdroje měření ani reanalýzy se do aktuální předpovědi nezařazují. Zastaralá, nedostupná nebo při posledním sběru chybující předpověď je z konsenzu vyřazena; jednotlivý zdroj zůstává samostatně dohledatelný v dashboardu.

Stáří se odvozuje od skutečného `last_success` a konfigurovaného limitu `settings.freshness_hours`, nikoli od vytvoření souhrnného JSON. U offline snímku se způsobilost a časový rozsah posuzují vůči času snímku. Neúplný zdroj může přispět konkrétním platným teplotním bodem; neúplné denní či noční statistiky se neposuzují jako úplné.

Každá modelová rodina `model_family` přispívá k jednomu okamžiku pouze jednou. MET Norway pro Čilec a IFS přes Open-Meteo sdílejí rodinu `ecmwf_ifs`; přednost má explicitní hodinová řada IFS. MET se použije pouze tam, kde v tomto okamžiku explicitní IFS chybí. Toto konzervativní seskupení nezaručuje nezávislost ostatních modelů: i různé rodiny mohou sdílet vstupní data.

## Hodinová řada

Pro každý společný UTC okamžik se počítá minimum, maximum, medián, rozpětí a počet jedinečných rodin. U sudého počtu členů je medián průměr dvou prostředních hodnot. Chybějící člen se nedopočítává a za koncem jeho horizontu nepřispívá. Při jediném členu lze zobrazit jeho mediánovou hodnotu, ale `spread=null` a `consensus_confirmed=false`; rozsah se nevydává za potvrzený konsenzus.

Řidší šestihodinový okamžik není důkazem šesti souvislých hodin. Křivky se nevyhlazují a mezery se neinterpolují.

## Denní a noční statistiky

Používáme **medián jednotlivých modelových statistik z úplných odpovídajících intervalů**. Denní maximum je například medián úplných denních maxim modelů. Není to maximum hodinové mediánové křivky: tyto dvě veličiny se obecně liší.

Pro denní maximum/minimum se vyžaduje celé denní období; pro noční minimum celá navazující noc. Pro minimum/maximum za 24 hodin, průměr a počet hodin pod prahem se vyžaduje celý místní kalendářní den. Pro srážky se samostatně kontroluje pokrytí všech hodin srážkovými úhrny. Modelové rodiny se znovu deduplikují pro každou metriku. Proto se počty členů u různých metrik téhož dne mohou lišit; jsou uloženy v `metric_counts` a `metric_ranges`.

`daily.longest_frost_hours` zůstává mediánem úplných jednotlivých denních statistik. Události přes půlnoc jsou samostatná veličina: vznikají z konkrétní zvolené časové řady a nesmějí být zaměněny s mediánem délek událostí různých modelů.

## Explicitní demonstrace

Soubor `public/demo/dashboard.json` obsahuje výhradně deterministická fiktivní data vytvořená příkazem `node scripts/generate-demo.mjs`. Je fyzicky oddělený od produkčního `public/data/dashboard.json`. Dokument i každý zdroj mají `mode='demo'`. Funkce `datasetMode` a export CSV odmítají smíchání demonstračních a skutečných zdrojů.

Demonstrace se spouští pouze výslovnou volbou v aplikaci. Výpadek produkčního zdroje ji nikdy neaktivuje. HTML, CSV i tisk musí nést text **Demonstrační režim – fiktivní meteorologická data**. Fiktivní jména modelů označují scénář rozhraní; nejde o meteorologická data těchto producentů.

Testy ověřují medián, rozsah při jednom členu, společný model přes dva poskytovatele, stáří, neúplnou noc, rozdílné horizonty i rozdíl mezi mediánem extrémů a extrémem mediánové křivky. Oddělené testy pokrývají demonstraci a zákaz míšení režimů.
