# Area layouts

**Layouts** in the toolbar shows a station, ship, building or ground base as boxes on layers, as a plan and in 3D. GMs
draw the layouts, choose which rooms players see, and can place single rooms in the scene that is open.

## Looking around

- **Plan** shows one layer; pick it in the list on the right. Dashed outlines are the rooms one layer below.
- **3D View** shows all layers. The slider pulls them apart, and the boxes beside the layer names hide layers. Only the
  rooms of the chosen layer are named; point at another one to see its name.
- With the **Pan** tool (**Turn** in 3D), drag to move the plan or turn the view, and click a room to select it. In 3D,
  drag with the right button to move the view. Zoom with the mouse wheel or the magnifier buttons. **Fit** and **Reset
  view** go back to the start.
- With the **Laser pointer**, everyone who has the same layout open sees a dot in your player colour where you point,
  in both views and from any angle. Someone looking at the plan of another layer sees a button that takes them there.

## What players see

A layout has its own switch, the eye button beside the layout picker. While it says **Hidden from players**, players
can't pick or open the layout; GMs see "(hidden)" after its name. New and imported layouts start hidden.

Rooms are shown one by one. New and imported rooms are hidden from players, and look faded to GMs, with grey names
instead of white ones. Select a room and press **Hidden from players** to show it. It changes at once for players who
have the window open. **Show all** and **Hide all** appear when no room is selected. This works with Edit on or off.

Players see the shown rooms, the connections between them and the layers they are on, but not the notes.

**Show to players**, in the Plan and the 3D View, opens the layout for every connected player in the same view and on
the same layer. If the layout is hidden, it is shown first. Its hidden rooms stay hidden.

## Editing

Nothing can be changed by accident while **Edit** is off. Turn it on to change rooms and their connections, and
everything in **Layout Setup**. **Undo** goes back up to 50 steps, until you open another layout or reload, or another
GM changes this one. Undo also takes back showing or hiding rooms and the layout.

With Edit on, the Plan has a third tool, **Room placement**: drag over empty space to make a room, drag a room to move
it, or its corner to resize it. The arrow keys move the selected room and Delete removes it. A red dashed outline means
that two rooms share space.

Press **Connect to another room**, then click the other room, also in 3D or on another layer. Connecting the same two
rooms again removes the connection.

**Layout Setup** belongs to the open layout only. It holds:

- the layout's name, and a button to delete it
- its layers. Deleting a layer deletes its rooms.
- its room types, each with a colour
- its connection types, each with a colour, a line (solid, thick, dashed or dotted) and what it becomes in a scene: a
  door, a locked door or a gap

A new layout starts with a set of common types, such as a climbable passage (ladder, stairs) and a mechanical passage
(lift, tram). Rooms and connections of a deleted type turn grey.

**New** starts an empty layout. **Export** saves one as a file, with its setup, and **Import** adds it to another
world.

## Placing a room in the scene

Select the room. With Edit on you can set **Squares wide** and **Squares deep**. Press **Place in this scene** and
click where the room goes. Right-click or Esc cancels. The room's size on the plan only sets the first suggestion, two
squares for each plan cell.

This makes ordinary Foundry documents you can edit with the normal controls:

- a locked rectangle drawing with a floor pattern, below the other drawings
- walls around it
- a door, locked door or gap for each connection, as its type says, on the side that faces the connected room.

If a connected room is already placed and its doorway is within six squares, the new room snaps to it and they share
the door. Hold Shift to place it freely. Passages between layers only join up if their doors face each other.

**Place again elsewhere** and **Remove from this scene** (with Edit on) delete the floor and walls made for that room,
including any changes made to them. Tiles, tokens and lights stay. Remove a room from the scene before you delete it
from the layout; otherwise you have to delete its floor and walls by hand.

Placed rooms are visible to players like any other drawing. Use [manual fog](fog.md) to hide them.

## Code

Layouts are journal entries in the *Area Layouts* folder, which players have no permission for. Laser pointers are sent
between browsers and not stored.

`scripts/area-layout/` holds the rules in `layout-core.js` (rooms, layers (`decks` in the code), links, what players
see), `box-view.js` (3D projection, drawing order, pointers), `plan-view.js` (zoom) and `room-plan.js` (squares,
doors, walls), tested in `tests/area-layout.test.js`. `layout-svg.js` draws both views as SVG, `laser.js` shares
pointers, `laser-dots.js` draws them, `scripts/ui/covered-scene.js` slows the scene behind the window (see
[performance.md](performance.md)), `show-players.js` opens a layout for players, `layout-types.js` holds the room and
connection types, `layout-store.js` saves, `place-room.js` handles the canvas and `layout-app.js` is the window.
