# Uživatelská příručka

## Čtení dashboardu

Nejprve zkontrolujte čas posledního úspěšného získání jednotlivých zdrojů. Čas aktualizace celé stránky může být novější než dostupná data konkrétního poskytovatele. Při výpadku zůstávají poslední dostupné hodnoty viditelné a jejich stáří je součástí informace.

Přehledové karty uvádějí poslední měřenou teplotu a očekávané chladné období. U každé predikce sledujte uvedený zdroj nebo způsob kombinace modelů. Dlouhodobá předpověď má rostoucí nejistotu; malý rozdíl mezi několika modely nezaručuje správnost.

## Grafy a filtry

Sloupcový graf ukazuje maximum a minimum denního období a minimum následující noci. Kliknutí nebo klepnutí na den přepne hodinový graf na vybraný den s navazující nocí. Návrat k výchozímu zobrazení zruší detail. Výběrem zdroje a období omezíte právě zobrazovaná data.

Hodinový graf zobrazuje teploty bez vyhlazování, které by skrývalo krátký mráz. Jednotlivé zdroje lze vypínat. Noční podbarvení pomáhá orientaci; svislá hranice odděluje minulost od budoucnosti. Naměřené hodnoty, historický model a předpověď mají odlišný význam i styl čáry.

Rozsah hodinového grafu lze přepnout na 24 hodin, 3, 7, 14 či 28 dnů. Výchozí je 7 dnů. Ctrl + kolečko myši přibližuje a Shift + tažení posouvá časovou osu; **Obnovit přiblížení** vrátí původní rozsah. Grafy obsahují prahové čáry, standardně 0 °C a +5 °C.

V části **Zdroje a metodika → Nastavení intervalů a orientačních hranic** lze změnit začátek dne, začátek noci a oba teplotní prahy. **Použít nastavení** přepočte zobrazení, souhrn a export pro aktuální relaci. Uložená meteorologická data tím nevznikají ani se nepřepisují. Trvalé výchozí hodnoty kolektoru lze nastavit v `config/settings.json`; po změně spusťte sběr a znovu sestavte statickou aplikaci.

Doplňkové přehledy zobrazují počty hodin pod prahy, nejdelší denní souvislý mráz, srážky a dostupnou teplotu půdy. Teplota půdy má význam pouze s uvedenou hloubkou. Když zdroj veličinu neposkytuje, zůstává údaj prázdný.

## Metodika dne a noci

- Kalendářní den: od místní půlnoci do další půlnoci.
- Denní období: 06:00 včetně až 18:00 bez koncového okamžiku.
- Noční období: 18:00 včetně až 06:00 následujícího dne bez koncového okamžiku.
- Noc označená například „2. prosince“ začíná 2. prosince v 18:00 a končí 3. prosince v 06:00.

Při změně letního a zimního času se počet hodin upravuje podle `Europe/Prague`. Neúplný den nebo noc je viditelně označen; extrémy mohou skutečné minimum či maximum minout a počty hodin ukazují pouze dostupná data. Údaj „0 hodin mrazu“ není při neúplném pokrytí důkazem, že nemrzlo.

## Porovnání a export

Porovnání zdrojů používejte jen na stejné období a stejné veličiny. Referencí je měření ČHMÚ, ale jeho stanice leží jinde než modelový bod Čilce. Rozdíl obsahuje i vliv lokality, reliéfu a metodiky. Historie MET Norway se začne tvořit až průběžnou archivací; není zpětně získaným měřením.

Denní tabulka obsahuje zdroj, typ a úplnost údajů. Export CSV zachovává původ a typ dat, používá UTF-8 s BOM, středník jako oddělovač a desetinnou tečku. Pokud jej Excel nerozpozná automaticky, použijte řízený import. Tisk pro stavební dozor doplňuje zdroje, čas získání a metodiku; před předáním zkontrolujte náhled tisku a případné neúplné stránky.

## Použití při plánování stavby

Hranice 0 °C a +5 °C jsou orientační ukazatele. Dashboard nevydává závazné pokyny pro betonování, zakládání ani zemní práce. Teplota vzduchu nebo modelová teplota půdy nenahrazuje měření podloží, směsi či konstrukce na konkrétní stavbě. Posouzení pracovního postupu náleží příslušnému odborníkovi.

## Nové přehledy v MVP 1.1

Sedmidenní panel je mezi souhrnem a hlavním denním grafem. Jeho předpověď lze přepnout na konsenzus nebo konkrétní model. Všechny řádky používají stejnou teplotní stupnici s nastavenými referenčními prahy. U konsenzu se uvádějí počty úplných modelů pro den/noc; příliš krátký horizont nebo neúplné období nevytváří nuly. Kliknutí na den přepne hlavní detail včetně následující noci.

Konsenzus je nevažovaný medián jedinečných modelových rodin. MET a IFS se nepočítají dvakrát. Denní a noční extrémy jsou mediány úplných modelových extrémů, zatímco spojnicová křivka je hodinový medián. U mrazivých událostí konsenzu proto sledujete události této křivky, nikoli medián délek všech modelů. Při jediném modelu se nepotvrzuje rozpětí.

Část **Souvislé mrazivé události** používá stejné časové okno jako spojnicový graf; rozsah 28 dnů odhalí i starší události. Zobrazuje začátek, vzorkový konec, celkovou délku, minimum, průměr, typ, zdroj a nepotvrzené hranice. Půlnoc událost nedělí. Přepínač nad grafem vypne barevné značky událostí, noční podbarvení zůstává. Detail dne u ČHMÚ obsahuje desetiminutové hodnoty; dlouhé grafy používají hodinový přehled.

Na mobilu jsou další čtyři souhrnné karty sbalené pod **Další souhrnné údaje** a nahoře je posuvná navigace na sedmidenní panel, grafy, mráz a data. Široký denní graf i tabulka mají vlastní horizontální posouvání.

Demonstrační režim je výslovná adresa `?demo=1` a oddělený HTML soubor s příponou `-demo`. Označení **Demonstrační režim – fiktivní meteorologická data** musí být viditelné i ve výtisku a CSV. Skutečná data se při výpadku nikdy nenahrazují demonstrací. Offline přehled zůstává ukotvený k času snímku a sám se neaktualizuje.
