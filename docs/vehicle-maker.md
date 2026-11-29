# Vehicle Maker

**Vehicle Maker** is a tab of the **Market** window (toolbar). Anyone, players and GMs, can make a
vehicle there:

- **Name** and **icon**: click the icon left of the name to open the icon browser (the same icon
  folders the GMs allow for the Item Maker); **Default** goes back to the default vehicle art.
- **Start from**: pick a world vehicle to fill the whole form with its stats, crew line, description
  and weapons (a name you already typed is kept). Only the values are copied; the new vehicle is a
  separate actor. The list holds every world vehicle, except ones in Market folders the GMs hide from
  players.
- **Stats**: silhouette (0–10), speed (0–6), handling (−6 to +6), armour, hull trauma and system
  strain thresholds, defence fore and aft (0–4), and *Space vehicle*. Port and starboard defence
  appear from silhouette 5 up (smaller vehicles only have fore and aft zones in Genesys).
- **Crew and cargo**: crew (a text such as *1 pilot, 1 gunner*, written at the top of the
  description: the system's Crew tab lists crew members, not a text), passengers, encumbrance
  capacity, hard points, sensor range, and consumables (amount and how long, e.g. *3 months*).
- **Price**, rarity and *Restricted*. There is no Genesys formula for vehicle prices, so under the
  price the form shows what the world's vehicles of the same silhouette cost, for example *Vehicles
  of silhouette 2 in the world: 4 cost 8,000–25,000 (median 12,000).*
- **Weapons** (up to 12): **Add weapon** adds a row, or **Add from world…** copies a world ship
  weapon, or one on a world vehicle (with its icon and skill). Each row has a name, fire arcs (click
  to switch Fore, Aft, Port, Starboard, Dorsal, Ventral), damage, critical rating (0 for none), range
  (the system's vehicle range bands), special, and qualities: type in the search field and click a
  quality, or press Enter for the first result, then set its rank. Qualities are the world's item
  properties only GMs can edit, as in the Item Maker; copied weapons keep the qualities found there
  by name, and the form says which were left out. New weapons roll Gunnery.
- **Description**: plain text; an empty line starts a new paragraph.
- **Similar vehicles**: while you type a name, vehicles with similar names show under it (only ones
  you can see).

**Create vehicle** saves it in the Actors sidebar, in the folder **Vehicle Maker › (your user
name)**, and opens its sheet. You own it and everyone else can view it. Its token is linked to the
actor, with hull trauma and system strain as bars, as for vehicles made in the system. The form
keeps its values until you create the vehicle or click **Clear**.

## How it works

Players may not create world actors (Foundry's default permissions), so a player's Vehicle Maker
asks the active GM's client over the module socket (the same relay as the Item Maker). That client
builds the vehicle from the form's plain values: numbers are clamped, qualities are looked up by id
among the world's GM-only item properties, and the image must be in the allowed icon folders, the
default art, or the image of the vehicle the form started from (weapon icons only come from the
world ship weapon a row was copied from). **A GM must be online** for players to create vehicles.

Created vehicles carry the flag `flags.ffg-azecraft-addon.vehicleMaker = { createdBy, createdAt }`.
The folders are found by their flag (`vehicleMakerFolder`: `root`, or the creator's user id), so GMs
can rename, recolour or move them.

Files: `scripts/market/vehicle-maker-core.js` (rules: drafts, actor data, prefill, price hint;
unit-tested in `tests/vehicle-maker.test.js`), `scripts/market/vehicle-maker.js` (view, relay),
`templates/market/vehicle-maker.hbs`, `styles/vehicle-maker.css`.
