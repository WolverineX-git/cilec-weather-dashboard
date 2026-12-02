# ADR 0005: Oddělení uloženého počasí a publikace, ochrana produkčního artefaktu

Stav: implementováno lokálně pro MVP 1.1; skutečné Actions a Pages zatím neaktivovány.

## Problém

Původní workflow ukládal získané předpovědi až po sestavení frontendu. Chyba buildu by tak zahodila nově získaný archiv. Kopírování snapshotu přes adresář ze zdrojové větve mohlo ponechat staré soubory, které už archiv odstranil podle retence. Veřejný adresář Astro navíc obsahuje explicitní demonstrační data pro místní review.

## Rozhodnutí

Po úspěšném sběru se nejprve ověří výslovný produkční režim celého datasetu, zdrojů a označených záznamů, platné časy a alespoň jeden úspěšný zdroj s teplotními daty. Potom se uloží datová větev, následně se testuje a sestavuje frontend. Chyba frontendové části nevyvolá nasazení, ale nezničí již získané počasí.

Obnova datové větve nejprve bezpečně vyčistí pouze adresář `data/` v checkoutu, pak rozbalí jeho přesný snapshot. Samostatný Git index a root snapshot commit zůstávají; zápis chrání `--force-with-lease` a společná concurrency skupina.

Produkční artefakt znovu prochází validací a jeho generovaný adresář `dist/demo` se před uploadem odstraní. Symlink cíle je odmítnut. Demo zůstává samostatně dostupné pro lokální vývoj a označený offline export, ale není součástí produkčního Pages artefaktu.

## Důsledky

Výpadek všech poskytovatelů ani neoznačený/smíšený dataset nevede k publikaci. Při dílčím výpadku zůstávají staré hodnoty označené a ostatní zdroje mohou pokračovat. Ruční běh z vývojové větve nesmí zapisovat provozní větev ani nasazovat; tyto joby běží jen na výchozí větvi. Pages nadále vyžaduje `ENABLE_PAGES_DEPLOY=true`.

Uložení stavu před frontendovou kontrolou je záměrný kompromis: ukládají se ověřená meteorologická data i tehdy, když se ukáže chyba zobrazení. Produkční dataset bez explicitního `mode=production` je odmítnut; starší lokální data je nutné přegenerovat kolektorem.
