# ADR 0004: Nativní měření, souvislé události a neměnné forecasty

Stav: implementováno pro MVP 1.1 na vývojové větvi.

Původní hodinový výběr mohl skrýt krátký mráz a denní seskupení rozdělovalo událost o půlnoci. ČHMÚ proto uchovává `detail_records` po deseti minutách; `records` zůstává kompatibilním hodinovým srovnávacím pohledem. Denní statistiky i samostatné události používají nejjemnější podporované rozlišení, oddělují typy dat a přerušují potvrzenou kontinuitu při mezeře. Hranice se neinterpolují.

Původní archiv podle hodiny získání mohl přepsat plný snímek zkrácenou cache. Nové forecasty se archivují před filtrováním veřejného okna, atomickým create-only zápisem, s identitou modelu, časů a vědeckého obsahu. Neznámý čas vydání není odhadován. Shodný obsah se deduplikuje a již existující akvizice se nepřepisuje.

Retence je konfigurovatelná, nejméně 365 dnů. Historická referenční měření a reanalýzy se uchovávají v samostatných UTC denních souborech, kde jsou přípustné opravy poskytovatele. Veřejný JSON zůstává omezený a neobsahuje roční archiv. Dopady na Git, přenos a projekce jsou v `docs/retention.md`.

Čerstvost odděluje zpracování, získání, vydání a poslední měření. Zastaralá data se zachovají a označí, ale neprojdou do neoznačeného konsenzu. Samostatná úplnost nezaměňuje rozpracovaný den s výpadkem.
