# ADR 0002: Původ dat, UTC a místní kalendářní agregace

Stav: přijato.

## Kontext

Měření meteorologické stanice, historický modelový odhad a archivovaná předpověď nejsou zaměnitelné. Čilec používá pásmo s přechody letního času, takže den nemá vždy 24 hodin.

## Rozhodnutí

Každý zdroj a model zůstává oddělen. Záznam má čas platnosti, čas získání a dostupný čas vydání; neznámý čas vydání je `null`. Typ `observation`, `reanalysis`, `forecast` nebo `archived_forecast` se zachovává po celou dobu zpracování. Interní časy jsou UTC a kalendářní hranice se převádějí přes `Europe/Prague`.

Denní období je výchozím nastavením 06:00–18:00. Noc 18:00–06:00 patří datu jejího začátku. Úplnost se porovnává se skutečným počtem hodin v daném místním období. Chybějící hodiny se nedoplňují nulou a přerušují prokázaný souvislý mráz.

## Důsledky

Srovnání lze provádět pouze na společných metodicky srovnatelných údajích. Nulový počet mrazivých hodin v neúplném dni nevylučuje mráz. Modelové rozpětí se označuje jako rozpětí dostupných modelů, nikoli statistický interval spolehlivosti. Stanice a modelový bod musí být prostorově popsány.
