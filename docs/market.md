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
vehicle attachments: name, type, key stats, price, rarity (R: restricted), hard points (HP), encumbrance
(a vehicle's cargo capacity) and folder. Only what is in the world's sidebar is listed (not compendiums or items
on characters); the module itself ships no item list. To fill gaps from the books, GMs run the book
import macro (kept outside the module).

- **Sort**: click a column heading; click again to reverse. Cheapest first to start with.
- **Filter**: search words (matched against names, stats and folders), rarity from–to, price
  from–to, restricted (also, none or only), *Unpriced* (entries without a price are hidden
  otherwise), and a folder (with its subfolders).
- **Types**: click a type to show only that type, Shift-click to add more, click the only one again to
  show all. Each type shows how many the world has.
- **HP**: the hard points a weapon, armour or vehicle has for attachments; for attachments, how many
  they use. Gear has none.
- **Details**: click a name for its qualities, special rules, description and, for vehicles, defence,
  crew and weapons.
- **Open the full sheet**: the arrow button on each row, for everyone. Players without permission for
  the item or vehicle get a read-only copy; its permissions do not change.
- **Buy**: see [Buying](#buying).
- **Rarity guide** (bottom): the difficulty to find an item by rarity, the rarity changes by place,
  and the selling and trading rules, in short.
- The filters are kept while the window is closed (this computer only).

For GMs:

- **Open to players / Closed to players** switches buying on or off for players; they can always look.
- **Drag** a row onto a character or vehicle sheet to give it, or use **Buy** with *Give it for free*.
- **Hide from players**: pick a folder in the folder list, then *Shown to players* switches it to
  *Hidden from players* (and back). The eye button on a row does the same for one entry. Hidden folders and their subfolders are left out of players'
  lists; GMs still see them, dimmed. Players receive every world document from Foundry anyway, so this
  keeps the Market tidy rather than secret.
- **Export to journal** writes the rows shown (as filtered and sorted) into the journal entry
  *Price list*, readable by everyone, one table per type with links. Exporting again replaces its
  page, so it can hold a curated list (for example only gear under rarity 5).

The list updates when items, vehicles or folders change.

## Buying

**Buy** on a row opens a dialog: the character who pays, the quantity (gear, weapons and armour) and
the total. Credits are the character's own, and the price is the listed one (no haggling or rarity
check). Players buy for characters they own, GMs for any player's character. What happens then:

- **Gear, weapons, armour** go to the character, unequipped. More of the same gear adds to its quantity.
- **Attachments** are fitted straight onto one of the character's weapons or armour with enough free
  hard points (the system does not let characters carry loose attachments).
- **Vehicles** become a new vehicle in the Actors folder *Bought vehicles*, owned by the character's
  player. The Market does not list bought vehicles.
- **Vehicle weapons and attachments** go onto a vehicle the character's player owns; attachments need
  free hard points there.

The GMs and the character's player get a chat message with what was bought and the credits left.
Entries without a price can't be bought. Restricted ones can; the dialog says to check with the GM.
**A GM must be online**: the active GM's client carries out each purchase, one at a time, and checks
the price, credits, hard points and ownership itself.

## Development

`scripts/market/market-core.js` (types, rows, stats lines, filters, sorting, rarity guide, the journal
HTML; unit-tested in `tests/market.test.js`), `scripts/market/market-browse.js` (the Browse view:
rows from the world, details, filtering in place without re-rendering, hidden folders in the world
setting `marketHiddenFolders` (ids of folders and single entries), export; the journal is found by its flag `marketPriceList`),
`scripts/market/market-shop.js` (buying: dialog and the GM side; world setting `marketOpen`, flags
`marketBought` on bought vehicles and `marketBoughtFolder` on their folder) with its rules in
`scripts/market/shop-core.js` (`tests/market-shop.test.js`), `scripts/market/gm-relay.js` (requests players relay to the active GM's client, shared by the makers),
`templates/market/nav.hbs`, `templates/market/browse.hbs`, `styles/market.css`. The window itself is
`ItemMakerApp` in `scripts/item-maker/item-maker.js` (id `azecraft-market`).
