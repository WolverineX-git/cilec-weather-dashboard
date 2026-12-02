# ADR 0006: Nevážený konsenzus a oddělená demonstrace

Stav: implementováno pro MVP 1.1.

Konsenzus je odvozený zdroj ve frontendu; původní zdroje ani jejich archiv se nepřepisují. Hodinový medián a rozpětí používají čerstvé dostupné body, jednu modelovou rodinu jednou. MET Norway a explicitní IFS jsou konzervativně seskupeny. Rozpětí vyžaduje nejméně dvě rodiny a není interval spolehlivosti.

Denní a noční extrémy jsou mediány úplných odpovídajících modelových statistik. Nejsou extrémy hodinové mediánové křivky. Události mrazu konsenzu vznikají z hodinového mediánu a jsou tak označeny. Historická přesnost neurčuje váhy, protože archiv ještě není dostatečný.

Výslovná volba `?demo=1` načítá pouze samostatný soubor `public/demo/dashboard.json`, s režimem na dokumentu i zdrojích. Automatický fallback není přípustný. HTML, CSV i tisk nesou označení fiktivních hodnot. Produkční guard odmítá smíšené/demonstrační vstupy a odstraní demo soubory z generovaného publikačního artefaktu. Oba offline HTML exporty mají samostatný název a ukotvení k času snímku.
