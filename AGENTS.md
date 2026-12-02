# Pokyny pro vývoj

- Projekt je lokální MVP. Nevytvářej vzdálený repozitář a nepublikuj bez výslovného souhlasu uživatele.
- Používej Astro, TypeScript, Chart.js a Python. Frontend musí být statický.
- Uživatelské rozhraní i dokumentace jsou v češtině. Časy ukládej v UTC, zobrazuj v Europe/Prague.
- Nikdy nevkládej smyšlené počasí do produkčních dat. Měření, reanalýzu a předpovědi vždy rozlišuj.
- Chybějící hodnoty jsou null, nikoli nula. Neinterpoluj přes mezery v měření a neprodlužuj horizont modelů.
- Noc 18:00–06:00 patří datu začátku noci. Počet hodin i úplnost počítej z časových intervalů s ohledem na DST.
- Každý zdroj má samostatný adaptér. Výpadek jednoho zdroje nesmí zneplatnit ostatní ani smazat poslední platná data.
- Zachovej zdroj, model/stanici, čas získání a dostupný čas vydání každého záznamu.
- Teplotní hranice jsou orientační. Dashboard nesmí vydávat závazné doporučení pro stavební práce.
- Před předáním spusť testy kolektoru, npm run check a npm run build. Vizuálně ověř desktop i mobil, pokud je dostupný prohlížeč.
- Významné kompromisy zaznamenej do docs/adr a docs/limitations.md. Používej logicky oddělené commity.
- Necommituj přístupové údaje, přesnou parcelu, runtime .tools, node_modules ani surové objemné soubory.
- MVP 1.1 se vyvíjí na `feature/mvp-1.1`; bez souhlasu neslučuj do `main`.
- Archivované snímky jsou neměnné a identifikují poskytovatele, model a dostupný čas vydání/získání. Cache nesmí archiv přepsat zkrácenou řadou.
- Zachovej `detail_records` ČHMÚ v 10minutovém kroku. Denní extrémy, trvání a mrazivé události vycházejí z nejjemnějšího dostupného rozlišení; `records` zůstávají hodinovým srovnávacím pohledem.
- Mrazivá událost pokračuje přes půlnoc a končí nepotvrzenou hranicí při mezeře. Překročení hranice neinterpoluj.
- Konsenzus započítává jednu modelovou rodinu jednou. Denní extrémy jsou mediány úplných modelových extrémů; události hodinového mediánu označ samostatně. Rozpětí vyžaduje alespoň dva modely.
- Demo data existují pouze ve `public/demo/`, vyžadují výslovný režim a výrazné označení v HTML, CSV i tisku. Nikdy nejsou fallbackem produkčních dat. Publikační workflow demo data odmítá.

