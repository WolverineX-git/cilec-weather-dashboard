# Aplikační a datová architektura

Dashboard je statický web. Přístup k meteorologickým rozhraním probíhá při sběru v Pythonu, nikoli při návštěvě stránky. Není zapotřebí vlastní aplikační server ani placená AI služba.

```mermaid
flowchart LR
    CHMI[ČHMÚ · měření] --> Adapters[Samostatné Python adaptéry]
    MET[MET Norway · předpověď] --> Adapters
    OM[Open-Meteo · historie a modely] --> Adapters
    Adapters --> Raw[Surové odpovědi]
    Raw --> Validate[Validace a normalizace v UTC]
    Validate --> History[Normalizované záznamy]
    Validate --> Archive[Archiv předpovědí]
    History --> Aggregate[Denní a noční agregace Europe/Prague]
    Archive --> Future[Podklad pro budoucí vyhodnocení přesnosti]
    Aggregate --> JSON[public/data/dashboard.json]
    JSON --> Astro[Astro + Chart.js]
    Astro --> Static[Statické soubory dist]
    Static --> Local[Lokální prohlížeč]
    Static --> Pages[GitHub Pages · až po povolení]
```

## Oddělení odpovědností

Adaptér rozumí rozhraní konkrétního poskytovatele, jeho jednotkám, časům a původu dat. Normalizace převádí údaje do společného formátu, ale nesjednocuje jejich vědecký význam: měření zůstává měřením, reanalýza modelovým odhadem a předpověď předpovědí.

Agregační vrstva přiřazuje nativní časové vzorky do místních kalendářních dnů a nočních období. Výsledky doprovází počty dostupných a očekávaných hodin. Frontend pouze filtruje, vykresluje a exportuje zpracovaná data; zdrojová data neupravuje.

## Uložení a životní cyklus

| Vrstva | Umístění | Účel |
|---|---|---|
| Surová data | `data/raw/` | Poslední odpovědi rozhraní pro diagnostiku |
| Normalizované záznamy | `data/normalized/` | Zachování dostupné historie a posledních dobrých dat |
| Archiv předpovědí | `data/archive/` | Předchozí výhledy včetně času získání, komprimované soubory |
| Frontend | `public/data/dashboard.json` | Omezený rozsah dat, agregace a metadata zdrojů |
| Zdrojový kód | větev `main` | Implementace, konfigurace, dokumentace a uzamčené závislosti |
| Automatizační stav | větev `weather-data` | Jediný snapshot provozních souborů, oddělený od zdrojové historie |

MVP 1.1 používá konfigurovatelnou retenci nejméně 365 dnů; předpovědi v data/archive jsou neměnné, referenční měření a reanalýzy se samostatně uchovávají v data/history. Snapshot větev obsahuje všechny právě uchovávané archivní soubory, ale nemá narůstající historii každého hodinového přepisu. Obnova ztracené větve vyžaduje vlastní zálohu; starší forecast nelze následně spolehlivě zrekonstruovat z aktuálního API.

## Čas, kvalita a porovnání

Všechny uložené okamžiky jsou UTC. Kalendářní agregace používají pravidla IANA `Europe/Prague`, takže den může mít při změně času 23, 24 nebo 25 hodin. Den 06:00–18:00 a noc 18:00–06:00 jsou samostatné množiny hodin; noc patří k datu začátku.

Chybějící data jsou `null` nebo chybějící záznam, nikdy automatická nula. Neúplné úhrny a počty hodin představují pouze dostupnou část období. Srážky se nesmí sečíst přes překrývající se intervaly. Intervalová či řidší data se nesmí vydávat za hodinové měření.

Odchylky se počítají jen ze společných platných okamžiků nebo metodicky srovnatelných agregací. Měření stanice a modelový bod nejsou prostorově totožné; v rozhraní se proto uvádí stanice a vzdálenost. Rozpětí modelů je popis jejich rozdílu, nikoli kalibrovaná pravděpodobnostní nejistota.

## Odolnost a idempotence

Každý zdroj se zpracovává samostatně. Chyba jednoho adaptéru neblokuje ostatní. Poslední úspěšně získané hodnoty se zachovávají a zdroj dostane stav výpadku; čas vytvoření dashboardu se nesmí zaměnit s časem posledního úspěchu konkrétního zdroje.

Normalizované záznamy jsou identifikovány zdrojem, typem a okamžikem platnosti. Archiv rozlišuje i běh předpovědi / okamžik získání. Opakování stejného běhu nesmí vytvářet duplicitní záznamy. Frontend JSON se zapisuje atomicky, aby klient nečetl rozpracovaný soubor.

```mermaid
sequenceDiagram
    participant G as GitHub Actions
    participant S as weather-data
    participant C as Python collector
    participant A as Meteorologická API
    participant B as Astro build
    participant P as GitHub Pages
    G->>S: Obnoví poslední snapshot data/
    G->>C: Spustí sběr a agregace
    C->>A: Nezávislé požadavky s limity a identifikací
    A-->>C: Dostupná skutečná data / chyba zdroje
    C-->>G: Nový JSON a stav jednotlivých zdrojů
    G->>G: Produkční kontrola meteorologických dat
    G->>S: Atomicky nahradí snapshot s kontrolou původního SHA
    G->>B: Ověří frontend a sestaví statický artefakt
    opt ENABLE_PAGES_DEPLOY == true
        G->>P: Nasadí ověřený artefakt
    end
```

Výchozí oprávnění workflow jsou pouze pro čtení. Sběr potřebuje zápis obsahu kvůli provozní větvi; nasazovací job získá `pages: write` a `id-token: write` pouze pro explicitně povolené Pages nasazení. Společná concurrency skupina serializuje ruční i plánované běhy. Zdrojová větev se při hodinovém sběru nepřepisuje.

## Rozšíření MVP 1.1

```mermaid
flowchart LR
  Raw[ČHMÚ 10min vstupy] --> Native[detail_records: původní dostupné vzorky]
  Native --> Hourly[records: vzorky v celou UTC hodinu]
  Native --> Daily[daily: nativní extrémy a doby]
  Native --> Events[frost_events: události přes půlnoc]
  Hourly --> Comparison[Hodinové srovnání zdrojů]
  Native --> ReferenceArchive[data/history: reference 365 dnů]
  Forecast[Úplný forecast poskytovatele] --> Immutable[data/archive: neměnný a deduplikovaný]
  Forecast --> Window[Omezené veřejné okno]
  Window --> Health[Čerstvost, dostupnost a úplnost]
  Health --> Consensus[Jedinečné modelové rodiny a medián]
  Daily --> UI[Sedmidenní přehled a grafy]
  Events --> UI
  Consensus --> UI
  UI --> HTML[Samostatný offline snímek]
```

Backend vytváří verzi datového kontraktu 2 a zůstává v Pythonu. Odvozený konsenzus se počítá v čistých JS funkcích; původní zdroje se tím nepřepisují. Změny denních hranic v relaci používají stejnou metodiku jako Python, což kontrolují testy skutečných dat. Čerstvost používá původní časy, nikoli nově vytvořený souhrnný soubor.

Demo má vlastní fyzický soubor a režim, nikoli další zdroj uvnitř produkčního datasetu. Produkční guard je bariérou před uložením a publikací. Validovaný meteorologický stav se ukládá před frontendovým buildem, aby chyba buildu neztratila nové archivní snímky; deploy má stále závislost na úspěšném buildu. Konkrétní kontrola je v [review workflow](workflow-review.md). Růst a kompromisy Gitu popisuje [retenční analýza](retention.md).
