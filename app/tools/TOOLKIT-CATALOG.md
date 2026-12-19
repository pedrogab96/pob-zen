# Item and gem catalog

Extracted on 2026-12-14 from the local `poe2-toolkit`, using the tables of patch `1.0.0.3.3`.

- 5,372 items, including bases and uniques.
- 1,349 gems, with requirements per level, description data per level and description art.
- 4,486 distinct PNG files, shared when the same image serves more than one entry.
- Missing images: Zalatl's Ire, Gatecrasher and Silver Wolves Heirloom.
- Data and images in `app/screen/catalog/`, about 184 MB. The project already copies this folder to the build output.

## Use in the app

`index.html` loads `js/catalog.js`. The `Catalog` object reads the local files on demand, with no Node and no network on the user's install:

```js
await Catalog.search('items', 'Vaal');
await Catalog.search('gems', 'Ice Nova', { category: 'active', limit: 40 });
await Catalog.item('Vaal Cuirass');
const gem = await Catalog.gem('SkillGemIceNova');
await Catalog.icon(gem.icon ?? gem.itemArt);
await Catalog.manifest();
```

Search returns `{ total, entries }`. Reading a missing entry or image returns `null`. Reading a gem includes the requirements and the data per level. Read failures raise an error (with a Portuguese user message) and allow trying again.

The catalog provides reference data. Build numbers still come from the PoB engine. Data and engine versions are independent: an entry in the catalog does not prove that the pinned engine supports it. For uniques, the toolkit does not provide the base or every modifier; unfilled fields do not mean zero requirement. This change does not create a selection screen nor allow equipping items or swapping gems from the catalog.

## Repeat the extraction

```powershell
node app/tools/extract-toolkit-catalog.mjs
node app/tools/check-toolkit-catalog.mjs
```

The first command reuses the extraction and the patch recorded in `.ggpk-extract/config.json` in the toolkit. For another toolkit folder, pass the path as the first argument. For another output, pass the second argument. It does not update the engine or the game tables automatically.

## Checked

Counts, PNG signature of all images, search, item reading, gem reading with per-level data, image resolution and missing entries passed. JavaScript syntax checked. No new package or Windows window validation was done in that change.
