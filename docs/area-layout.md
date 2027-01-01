# Area layouts

**Layouts** in the toolbar shows a station, ship or building as boxes on decks, as a plan and in 3D. GMs draw the
layouts, choose which rooms players see, and can place single rooms in the scene that is open.

## Looking around

- **Plan** shows one deck; pick it in the list on the right. Dashed outlines are the rooms one deck below.
- **3D View** shows all decks. The slider pulls them apart, and the boxes beside the deck names hide decks. Only the
  rooms of the chosen deck are named; point at another one to see its name.
- With the **Pan** tool (**Turn** in 3D), drag to move the plan or turn the view, and click a room to select it. In 3D,
  drag with the right button to move the view. Zoom with the mouse wheel or the magnifier buttons. **Fit** and **Reset
  view** go back to the start.
- With the **Laser pointer**, everyone who has the same layout open sees a dot in your player colour where you point,
  in both views and from any angle. Someone looking at the plan of another deck sees a button that takes them there.

## What players see

New and imported rooms are hidden from players, and look faded to GMs. Select a room and press **Hidden from players**
to show it. It changes at once for players who have the window open. **Show all** and **Hide all** appear when no room
is selected. This works with Edit on or off.

Players see a layout in their list once one of its rooms is shown. They see shown rooms, the links between them and the
decks they are on, but not the notes.

## Editing

Nothing can be changed by accident while **Edit** is off. Turn it on to rename decks and rooms, set types, notes and
links, and add or remove decks. **Undo** goes back up to 50 steps, until you open another layout or reload, or another
GM changes this one. Undo also takes back showing or hiding rooms.

With Edit on, the Plan has a third tool, **Room placement**: drag over empty space to make a room, drag a room to move
it, or its corner to resize it. The arrow keys move the selected room and Delete removes it. A red dashed outline means
that two rooms share space.

**Link to another room**, then click the other room, also in 3D or on another deck. A link is a door, an open passage, a
climbable passage (ladder, stairs), a mechanical passage (lift, tram), or blocked. Linking the same two rooms again
removes the link.

**Room Types** holds the names and colours that all layouts in the world share. Rooms of a deleted type turn grey.

**New** starts an empty layout. **Export** saves one as a file, with its room types, and **Import** adds it to another
world.

## Placing a room in the scene

Select the room. With Edit on you can set **Squares wide** and **Squares deep**. Press **Place in this scene** and
click where the room goes. Right-click or Esc cancels. The room's size on the plan only sets the first suggestion, two
squares for each plan cell.

This makes ordinary Foundry documents you can edit with the normal controls:

- a locked rectangle drawing with a floor pattern, below the other drawings
- walls around it
- a door for each link, on the side that faces the linked room. Climbable and mechanical passages also get a door, a
  blocked link gets a locked one, and an open passage leaves a gap.

If a linked room is already placed and its doorway is within six squares, the new room snaps to it and they share
the door. Hold Shift to place it freely. Passages between decks only join up if their doors face each other.

**Place again elsewhere** and **Remove from this scene** (with Edit on) delete the floor and walls made for that room,
including any changes made to them. Tiles, tokens and lights stay. Remove a room from the scene before you delete it
from the layout; otherwise you have to delete its floor and walls by hand.

Placed rooms are visible to players like any other drawing. Use [manual fog](fog.md) to hide them.

## Code

Layouts are journal entries in the *Area Layouts* folder, which players have no permission for. Laser pointers are sent
between browsers and not stored.

`scripts/area-layout/` holds the rules in `layout-core.js` (rooms, decks, links, what players see), `box-view.js` (3D
projection, drawing order, pointers), `plan-view.js` (zoom) and `room-plan.js` (squares, doors, walls), tested in
`tests/area-layout.test.js`. `layout-svg.js` draws both views as SVG, `laser.js` shares pointers, `room-types.js` and
`layout-store.js` save, `place-room.js` handles the canvas and `layout-app.js` is the window.
