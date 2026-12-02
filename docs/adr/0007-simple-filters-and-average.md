# ADR 0007 – jednoduché filtry a průměr

Dodatečné B03/C05 nahrazují předchozí preferenci mediánu v hlavním pohledu. Výchozí předpověď je aritmetický průměr jedinečných čerstvých modelových rodin; denní agregace vznikají z této hodinové křivky. Medián modelových extrémů zůstává samostatnou analytikou. Intervalové úsečky zobrazují rozsah jednotlivých modelových extrémů, nikoli statistický interval spolehlivosti průměru.

Hlavní výběr předpovědi nikdy nemění historický zdroj. Centrální historie je ověřená reanalýza ERA5 pro bod Čilce, se zpožděním a bez doplňování chybějících dnů. Poděbrady zůstávají měřenou referencí; jiné historické zdroje se volí v pokročilém nastavení. Analýza Agropočasí/ČHMÚ a důvody neintegrace jsou v `docs/b03-c05-final.md`.

Výběr období/modelu je sdílený napříč panely a exporty. Přetrvávající nastavení je validované; nedostupný model nemá automatický náhradní forecast. Doplňkové křivky jsou standardně vypnuté. Vizuální a cloudové ověření zůstávají oddělené od automatických výpočtových testů.
