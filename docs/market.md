# Market

**Market** in the toolbar (next to the Scene list) opens a window with four tabs:

- **Browse** (below): every item and vehicle in the world with its price and rarity.
- **Item Maker**: make a weapon, armour, gear or attachment, see [item-maker.md](item-maker.md).
- **Vehicle Maker**: make a vehicle, see [vehicle-maker.md](vehicle-maker.md).
- **Price table**: what made items' stats and properties cost (GMs edit it), see
  [item-maker.md](item-maker.md#price-table).

The window remembers the last tab.

## Browse

Lists the world's weapons, armour, gear, attachments, vehicles (vehicle Actors), vehicle weapons and
vehicle attachments: name, type, key stats, price, rarity (R: restricted), encumbrance (a vehicle's
cargo capacity) and folder. Only what is in the world's sidebar is listed (not compendiums or items
on characters); the module itself ships no item list. To fill gaps from the books, GMs run the book
import macro (kept outside the module).

- **Sort**: click a column heading; click again to reverse. Cheapest first to start with.
- **Filter**: search words (matched against names, stats and folders), rarity from–to, price
  from–to, restricted (also, none or only), *Unpriced* (entries without a price are hidden
  otherwise), and a folder (with its subfolders).
- **Types**: click a type to show only that type, Shift-click to add more, click the only one again to
  show all. Each type shows how many the world has.
- **Details**: click a name for its qualities, special rules, description and, for vehicles, defence,
  crew and weapons. The arrow next to it opens the sheet (only for those who may open it: players
  usually see the details, not the sheet).
- **Rarity guide** (bottom): the difficulty to find an item by rarity, the rarity changes by place,
  and the selling and trading rules, in short.
- The filters are kept while the window is closed (this computer only).

For GMs:

- **Drag** a row onto a character or vehicle sheet to give it (players can only browse).
- **Hide from players**: pick a folder in the folder list, then *Shown to players* switches it to
  *Hidden from players* (and back). Hidden folders and their subfolders are left out of players'
  lists; GMs still see them, dimmed. Players receive every world document from Foundry anyway, so this
  keeps the Market tidy rather than secret.
- **Export to journal** writes the rows shown (as filtered and sorted) into the journal entry
  *Price list*, readable by everyone, one table per type with links. Exporting again replaces its
  page, so it can hold a curated list (for example only gear under rarity 5).

The list updates when items, vehicles or folders change.

## Development

`scripts/market/market-core.js` (types, rows, stats lines, filters, sorting, rarity guide, the journal
HTML; unit-tested in `tests/market.test.js`), `scripts/market/market-browse.js` (the Browse view:
rows from the world, details, filtering in place without re-rendering, hidden folders in the world
setting `marketHiddenFolders`, export; the journal is found by its flag `marketPriceList`),
`scripts/market/gm-relay.js` (requests players relay to the active GM's client, shared by the makers),
`templates/market/nav.hbs`, `templates/market/browse.hbs`, `styles/market.css`. The window itself is
`ItemMakerApp` in `scripts/item-maker/item-maker.js` (id `azecraft-market`).
