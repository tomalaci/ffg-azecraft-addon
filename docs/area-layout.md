# Area layouts

**Layouts** in the toolbar (GMs only) is for planning a station, ship or building as boxes on decks, looking at it
in 3D, and placing single rooms in the scene you have open.

## Planning

- **New** starts an empty layout with one deck. **Add deck** puts another on top. Click a deck to work on it and to
  rename it.
- On the plan, drag over empty space to make a room. Drag a room to move it, or its corner to resize it. With a room
  selected, the arrow keys move it and Delete removes it. The dashed outlines are the rooms one deck below.
- A selected room has a name, a type (its colour), notes and a height in decks. A room with a red dashed outline
  shares space with another one.
- **Link to another room**, then click the other room, also in the 3D view or on another deck. Choose what the link
  is: a door, an open passage, a lift or ladder, a tram, or blocked. Linking the same two rooms again removes the link.
- **Undo** goes back up to 50 steps, until you open another layout or reload, or another GM changes this one.

In the 3D view, drag to turn, scroll to zoom and click a room to select it. The slider pulls the decks apart, and the
boxes beside the deck names hide decks.

## Placing a room in the scene

Set **Squares wide** and **Squares deep**, press **Place in this scene** and click where the room goes. Right-click
or Esc cancels. The room's size on the plan only sets the first suggestion, two squares for each plan cell.

This makes ordinary Foundry documents you can edit with the normal controls:

- a locked rectangle drawing with a floor pattern, below the other drawings
- walls around it
- a door for each link, on the side that faces the linked room. Lifts and trams also get a door, a blocked link gets
  a locked one, and an open passage leaves a gap.

If a linked room is already placed and its doorway is within six squares, the new room snaps to it and they share
the door. Hold Shift to place it freely. Lifts only join up if their doors face each other.

**Place again elsewhere** and **Remove from this scene** delete the floor and walls made for that room, including any
changes made to them. Tiles, tokens and lights stay. Remove a room from the scene before you delete it from the
layout; otherwise you have to delete its floor and walls by hand.

Placed rooms are visible to players like any other drawing. Use [manual fog](fog.md) to hide them.

## Who can see a layout

Layouts are journal entries in the *Area Layouts* folder that players have no permission for, so Foundry doesn't show
them. As with every journal entry, the data is still sent to players' browsers, and a player who knows how to use the
browser console could read room names and notes. Keep real spoilers out of them.

**Export** saves a layout as a file, and **Import** adds it to another world.

## Code

`scripts/area-layout/`: `layout-core.js` (rooms, decks, links), `box-view.js` (3D projection and drawing order) and
`room-plan.js` (squares, doors, walls) hold the rules and are tested in `tests/area-layout.test.js`. `layout-svg.js`
draws both views as SVG, `layout-store.js` saves, `place-room.js` handles the canvas and `layout-app.js` is the window.
