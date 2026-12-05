# YGO Deck & Collection Companion

A browser-based tool for comparing Yu-Gi-Oh! decklists with your owned and wanted cards, and organizing card collections.

## Features

- Read `.ydk`, plain-text, and text-based Neuron PDF decklists, or paste a card list.
- Check cards against TCG, OCG, and Goat banlists, and create custom formats.
- See owned and wanted counts, add needed cards to owned lists, and update your wanted list.
- Organize cards into collections and lists, with search across your saved cards.
- Export and import a JSON backup of your collections and settings.

## Run locally

The app is static and has no build or install step. Serve the repository root with a local web server, then open the displayed address in a browser. For example, with Python 3:

```sh
python3 -m http.server 8000
```

Open <http://localhost:8000>. PDF parsing is provided by PDF.js from a CDN, and card data lookup uses the YGOPRODeck API, so those features require an internet connection.

## Tests

Tests use Node.js's built-in test runner and need no additional dependencies:

```sh
node --test
```

## Data and privacy

Collections, owned cards, wanted cards, and banlist settings are saved in the current browser's local storage. They are not synced between browsers or devices. Use the **Saved data** page to export a backup before clearing browser data or moving to another browser.
