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
(a vehicle's cargo capacity) and folder. The stats end with a weapon's qualities and, for items with the
flag `marketNote`, a few words on their special rule. Only what is in the world's sidebar is listed (not compendiums or items
on characters); the module itself ships no item list. To fill gaps from the books, GMs run the book
import macro (kept outside the module).

- **Sort**: click a column heading; click again to reverse. Cheapest first to start with.
- **Filter**: search words (matched against names, stats and folders), rarity from–to, price
  from–to, restricted (also, none or only), *Unpriced* (entries without a price are hidden
  otherwise), and a folder (with its subfolders).
- **Sub-categories**: with Weapons, Armour or Attachments chosen, a second row of buttons narrows it
  down (pistols, shotguns, sniper rifles, ...; light, medium and heavy armour, helmets, clothing). The
  category is worked out from the item's name, folder and stats; GMs can change it under the item's
  details (click its name, then *Category*). Sorting by *Type* also groups them.
- **Types**: click a type to show only that type, Shift-click to add more, click the only one again to
  show all. Each type shows how many the world has.
- **HP**: the hard points a weapon, armour or vehicle has for attachments; for attachments, how many
  they use. Gear has none.
- **Details**: click a name for its qualities, special rules, description and, for vehicles, defence,
  crew and weapons.
- **Open the full sheet**: the arrow button on each row, for everyone. Players without permission for
  the item or vehicle get a read-only copy; its permissions do not change.
- **Buy** and **Sell…**: see [Buying](#buying) and [Selling](#selling).
- **Rarity guide** (bottom): the difficulty to find an item by rarity, the rarity changes by place,
  and the selling and trading rules, in short.
- The filters are kept while the window is closed (this computer only).

For GMs:

- **Open to players / Closed to players** switches buying and selling on or off for players; they can always look.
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

## Selling

**Sell…** (top right) opens a dialog: the character, the item, the quantity and a slider for the share of
the price the character gets, from 0% to 100%. It starts at 100%, which undoes a purchase; by the rules
a sale brings 25%, 50% or 75%, depending on the check. The price is the one on the item's sheet; what
has no price can't be sold. A character can sell:

- **Weapons, armour and gear** it carries, however it got them. An item's last one is sold with the
  attachments bought for it, and their prices count too.
- **Attachments** bought in the Market: they come off the item with their effects.
- **Vehicles** bought in the Market, with the parts bought for them. The vehicle's Actor and its tokens
  are deleted. Vehicles the GMs handed out can't be sold here.
- **Vehicle weapons and attachments** bought in the Market. Those a vehicle came with are part of its
  price.

There is no GM approval: the GMs and the character's player get a chat message with the item, the credits
and the share. As with buying, a GM must be online, and closing the Market stops it for players.

## Development

In `scripts/market/`:

| File | What |
| --- | --- |
| `market-core.js`, `market-categories.js` | Types, rows, stats lines, prices, filters, sorting, rarity guide, the journal HTML; sub-categories. Pure; `tests/market.test.js`, `tests/market-categories.test.js` |
| `market-listing.js` | What is listed and for whom: world settings `marketHiddenFolders` (ids of folders and single entries) and `marketOpen`, flag `marketBought` |
| `market-browse.js` | The Browse view: rows from the world, filtering in place without re-rendering, actions |
| `market-details.js`, `market-export.js` | One entry's details, category choice (flag `marketCategory`) and read-only sheet; the journal export (flag `marketPriceList`) |
| `shop-core.js` | Rules for buying and selling. Pure; `tests/market-shop.test.js` |
| `market-accounts.js` | Who trades with what credits; `settle` moves the credits and moves them back if the trade fails (`tests/market-accounts.test.js`) |
| `trade-dialog.js` | The dialog buying and selling share |
| `market-shop.js`, `market-sell.js` | Buying (one entry in `DELIVERIES` per kind of delivery; flag `marketBoughtFolder` on the vehicles' folder) and selling |
| `item-data.js` | The inherent effect and encumbrance the system stores only when an item's sheet is saved; for bought and made items. Pure; `tests/item-data.test.js` |
| `gm-relay.js` | `registerRelay` and `request`: work the active GM's client does, for the shop and the makers (`tests/gm-relay.test.js`) |

Templates: `templates/market/nav.hbs`, `templates/market/browse.hbs`; styles: `styles/market.css`. The window itself is
`ItemMakerApp` in `scripts/item-maker/item-maker.js` (id `azecraft-market`).
