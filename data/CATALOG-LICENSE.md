# Coniugo expanded verb-bank attribution

The added verb data in `src/catalog.mjs` and its source snapshot `data/catalog-source.json.gz` are supplied under [Creative Commons Attribution-ShareAlike 4.0](https://creativecommons.org/licenses/by-sa/4.0/). This notice covers the adapted data, not unrelated application code.

The complete collection contains all 12,825 Italian headwords in the pinned **Ian Hamlin verb-data** dataset below. Those source tables and English definitions were extracted from **Wiktionary contributors** and published under CC BY-SA 3.0. Each record retains its source dictionary link, and the collection is pinned to the repository commit and archive hash in `catalog-provenance.json`.

The 686 previously refreshed dictionary records retain their English Wiktionary MediaWiki API tables, exact revision IDs and original cell text under CC BY-SA 4.0. These are distinct from the remaining tables imported from the pinned dataset; the complete collection has not been individually refreshed against today's dictionary. The combined adaptation is offered under CC BY-SA 4.0.

English gloss seed and the initial candidate records: **Ian Hamlin, verb-data**, commit `219257391a0e72250c472ce1559bbc188c1b8d50`, originally extracted from English Wiktionary and published under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/):
https://github.com/ian-hamlin/verb-data

Changes: imported every Italian headword, keeping the original 720 first and marking historical/variant entries; retained the previously refreshed tables; removed dictionary-internal stress notation while retaining written final accents; separated answer alternatives; removed negative commands from positive-command cards; separated reflexive participles from their clitic for compound formation; kept unsupported persons, tenses and compounds empty; retained dictionary-only entries without invented flashcards; shortened English glosses; converted the tables into the app's existing format. The notare table selection explicitly uses the standard “notice/note” sense, excluding the page's separate dialect table.

The original 36 entries, their 1,466 existing card identities and answer alternatives are retained unchanged. All 29,481 prior cards from the 720-verb release also remain unchanged. Their earlier sources and Anki-deck inspiration remain credited in Settings → Credits and the README.

Independent spelling checks use ItaloVerse's existing Morph-it! 0.48 extract, by Marco Baroni and Eros Zanchetta, dual-licensed CC BY-SA 2.0 / LGPL. The extract is not redistributed in this package.

No endorsement by Wiktionary, Wikimedia, Ian Hamlin, the Morph-it! authors, or the original Anki deck author is implied.


Version 1.5.0 also forms trapassato prossimo and futuro anteriore from each entry's attested auxiliary and participle, using standard auxiliary paradigms. Missing source persons or incomplete compound data remain unavailable. No earlier form is replaced. The application's source and release notes document this transformation.
