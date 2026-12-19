# POB Zen new screen (React + TypeScript)

The screen runs inside the app window (WebView2). The engine, the bridge and the window are the same as in the previous version.

## Build and test

- `npm ci` installs the dependencies; `npm run check` checks the types; `npm test` runs the short tests.
- `..\build-package.ps1 -Out POB-Zen-react` builds the screen and the app into `app\dist\POB-Zen-react`.
- `OficinaDeBuilds.exe --classic` opens the previous screen in the same app.
- `tests/compare-equipment.mjs` makes the same swaps in the previous and the new version and compares numbers, saved file and time.
- `tests/equipment-window-tests.mjs` walks the screen with real clicks and keys and saves screenshots.
- `tests/compare-gems.mjs` and `tests/gems-window-tests.mjs` do the same for Gems. `PORT` changes the test port.
- `tests/gems-preview-tests.mjs` checks that the preview of a gem gives the same number as the change made.
- `scripts/gems.mjs` generates the gem texts in `public/gems`. Do not edit by hand. Game art (`public/frame`, `public/gems`) is stored in the repository.

## Where everything lives

| Folder in `src` | Content |
| --- | --- |
| `bridge` | Typed messages between the screen and the app. The only place that talks to the engine. |
| `builds` | Open build, undo, save and import. |
| `equipment` | Inventory, details, swap, paste and item editor. |
| `gems` | Skills with their supports, gem details and the gem picker window. |
| `summary`, `notices`, `trade` | One area per folder. |
| `common` | Pieces and translations used by more than one area. |
| `styles` | `kit.css` and `frame.css` come from the design kit; the rest belongs to each screen. |

## Rules

- The screen never redoes a calculation of the engine: it asks and shows.
- Imported text enters as text, never as HTML. The page security policy stays `default-src 'self'`.
- The engine serves one request at a time, silent ones included. Do not ask for a calculation nobody will see.
- A new area gets its own folder and only reuses what is in `common`.
- `tests/tree-window-tests.mjs` tests the Tree in the real window (search, details, allocate, remove, attribute, keyboard, undo, window sizes), comparing with a second engine. The map is the current drawing of `screen/js/tree`, loaded by `src/tree/drawing.ts`.
- All numbers and Compare: `node tests/compare-window-tests.mjs build.xml other-build.xml captures-folder` (real window). Use another build of the same tree version to test the colored map and one of a different version to test the warning.
- `tests/create-window-tests.mjs` and `tests/update-window-tests.mjs`: create an item from scratch and update from the game in the real window.
- `tests/overlay-window-tests.mjs`: opens the price window over the game with the shortcut (the item text is sent as the app does) and saves screenshots; the trade site answers are simulated.
