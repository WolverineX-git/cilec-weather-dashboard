# Plán a výchozí stav MVP 1.1

Iterace probíhá na větvi `feature/mvp-1.1`. Výchozí `main` zůstává na commitu `496c6a1`; sloučení ani publikování nejsou povoleny.

Výchozí ověření 2. 12. 2026: 29 Python testů a 11 JavaScript testů prošlo. Oproti zadání jsou již přítomny dva testy samostatného HTML exportu. Funkční offline export a jeho ukotvení k času snímku se zachovávají.

## Pořadí práce

1. A01–A04: opravit neměnnost archivu, zachovat desetiminutová měření, přidat události mrazu přes půlnoc a samostatnou čerstvost zdrojů; doplnit regresní testy.
2. B01–B03: nastavit konfigurovatelnou roční retenci s odhadem růstu, přidat metodicky popsaný konsenzus a posoudit doplňkové stanice.
3. C01–C04: integrovat sedmidenní přehled, události mrazu, kompaktní mobilní ovládání a explicitní izolovaný demo režim.
4. D01–D03: ověřit licence, přezkoumat workflow včetně ochrany proti demo datům, prověřit CSV, tisk a HTML export.
5. E01–E03: spustit původní i nové testy, ověřit sestavení a Pages cesty, aktualizovat dokumentaci, vytvořit nový HTML export a závěrečný report.

## Ověřené nálezy před změnami

- Archiv zapisoval do názvu odvozeného pouze z hodiny získání a existující soubor mohl přepsat: A01 vyžaduje opravu.
- Nejdelší mráz byl počítán v denních skupinách: A02 vyžaduje samostatné události přes hranice dní.
- ČHMÚ desetiminutové vstupy byly zredukovány na vzorky v celou hodinu: A03 vyžaduje zachování detailu.
- Frontend již rozlišoval modelovou historii, měření, předpovědi a neúplné úhrny srážek. Tyto funkce se zachovají.
- Chybějící údaje již nebyly nahrazovány nulou. Výpadek jednoho poskytovatele již zachovával poslední dostupná data; doplní se stáří a přísnější výběr do souhrnů.
- Produkční aplikace nepoužívala smyšlená data ani automatický demo fallback. Nový demo režim musí zůstat výslovnou volbou a odděleným souborem.
- Nasazení již bylo řízeno opt-in proměnnou. Publikování zůstane vypnuté a provoz bez vzdáleného repozitáře nebude vydáván za ověřený GitHub běh.

Vizuální ověření závisí na dostupnosti bezpečného ovládání prohlížeče. Dřívější pokus ve Windows skončil kvůli neověřitelné URL. Neprovedené kontroly budou v reportu výslovně označeny.
