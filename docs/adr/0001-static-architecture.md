# ADR 0001: Statický dashboard a oddělený sběr

Stav: přijato pro lokální MVP.

## Kontext

Aplikace má fungovat bez vlastního serveru, bez placených AI služeb a s minimálními provozními náklady. Meteorologická rozhraní mají rozdílné formáty, limity, CORS pravidla a podmínky identifikace klienta.

## Rozhodnutí

Sběr, validaci, normalizaci, archivaci a agregace zajišťuje Python. Výstupem je veřejný JSON omezený na potřeby dashboardu. Astro sestaví statický web a Chart.js vykreslí interaktivní grafy. Při návštěvě dashboard nevolá meteorologická rozhraní.

## Důsledky

Web lze provozovat lokálně nebo na GitHub Pages bez backendu. Identifikační údaje meteorologických klientů ani případné klíče se nevkládají do frontendu. Čerstvost závisí na úspěchu plánovaného sběru, proto se uvádí stáří každého zdroje. Aktuálně probíhá pouze lokální předání; vzdálený repozitář ani online publikace nejsou součástí této etapy.
