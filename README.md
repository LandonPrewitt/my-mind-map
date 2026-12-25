# My Mind Map

Local-first, multi-subject interactive mind map application for learning any topic from first principles.

## Finding your way around

The app tour opens automatically on first use only. Closing the app mid-tour counts as a visit. Choose the compass (**Show app tour**) in the header from either view to replay it anytime. Escape or **Skip tour** closes it. The local app remembers first use in your saved preferences, and the browser-only demo remembers it in the browser profile.

The animated examples let you pick out words, try different arrow directions and move Earth around the Sun. Use **Minimize tour** while you work, then **Resume tour** to pick up where you left off. Each tip appears beside the highlighted control. The tour opens relevant questions and scrolls to the field it describes. The tour follows your device's reduced-motion preference.

Five steps teach the grid's keyboard shortcuts: working on a node, saving, finding your way around, copying, undoing and drawing arrows, and keys you hold while using the mouse. Press a key to light it up in the tour, or click the map first to use it for real.

1. Choose **New mind map**, name the topic and press Enter. Outside the tour, **More options** lets you customize the folder, group and starter node.
2. Double-click empty space on the grid or choose **+** in the map toolbar to create a node without opening the side panel. Type its name directly on the node and press Enter or Escape (or click away) to save, or leave it empty to default to "New node". As you type, nodes from your other maps whose names start with the same text appear below; pick one with the mouse or arrow keys and Enter to reuse it (see [Nodes shared between maps](#nodes-shared-between-maps)). Use the pencil to edit its properties or turn it into a group. The symbol beside its name shows whether it is a Concept or a Thing.
3. In **Questions**, choose **+**, type one question and select **Add question**. Write a short answer and choose **Mark answered**. Add other questions as they occur to you.
4. Expand a question to work directly with its text. Highlight a phrase in the question or answer and choose **Node**. Repeat for the other ideas and examples. Highlight the words that connect them and choose **Link**.
5. Select the question to see its nodes on the map. Add definitions under **Undefined nodes** or edit a node later. You can also save definitions before answering. Node definitions and group descriptions use a live rich-text Markdown editor (headings, emphasis, underline, strikethrough, lists, code, blockquotes, and links) with a formatting toolbar that highlights active styles, a saved text-size adjuster that scales both the editor and reading view, and an optional raw-Markdown source toggle.
6. Try **Add relationship**, navigate the grid, then use **Find path** to trace the shortest chain between two nodes. Finish by trying an interactive visual.

### Map controls

- A map opens with nothing selected, and the side panel shows the map overview. This also applies when you refresh the page or switch maps.
- Click the search icon in the map toolbar or press `/` to open search and link filtering. Search for a node, group or `#tag`; exact names appear first. In the path finder, search fills the start if it is empty, then the destination.
- **All links** shows every connection. **Concepts** and **Things** keep connections where both ends have that meaning.
- Move the map by dragging empty space, by scrolling with two fingers, or by holding Space and dragging from anywhere, even over a node. Turn the mouse wheel, pinch, or hold Ctrl/Cmd while scrolling to zoom. Wheel zoom glides smoothly and speeds up the more you scroll. Shift + wheel moves the map sideways. On a touch screen, drag empty space with one finger to move the map and pinch to zoom. Click the zoom percentage to fit the current view.
- To select several items with a mouse or trackpad, press on empty space or inside a group and hold still for about a third of a second. When a faint circle appears around the pointer and the whole map dims, drag to draw a selection box. Every node and group with at least half its area inside the box lights up as you drag, and those are the ones selected when you let go. Selecting a group includes everything in it. A box that starts inside a group never selects that group, however much of it you cover, so you can pick just the items in it. To select a group with the box, start outside it. If you move before the circle appears, you drag the map or the group instead. Dragging a group by its title always moves it, however long you hold first. Drag any selected item to move them all together; one undo puts them all back. Click a single item to select just that one, or press Escape or click empty space to clear the selection. Escape also cancels a box you are still drawing, and holding without dragging counts as a click, so inside a group it selects that group. In the path finder and the focused view, dragging empty space always moves the map.
- When you drop several selected items onto a node or into another group, they all join it. If the item you are dragging stays where it belongs (in its own group or on open canvas), every item keeps its own group. Delete, copy, rename and description shortcuts work on one item at a time, so they do nothing while several are selected.
- Use **Pack groups** in the map toolbar to gather top-level groups and ungrouped nodes into a tight temporary view (moving is paused while packed). Click **Unpack groups** to ease everything back to its previous place, or on an editable map click **Keep packed layout** (the solid checkmark joined to that button) to save the packed arrangement, exit packed view without shifting, and resume moving (undo restores the previous layout).
- Use the side-panel toggle in the map toolbar (or in the panel header) or press `]` to collapse or reopen the details panel. Your choice is remembered across reloads, and selecting nodes on the map leaves a collapsed panel closed until you open it or start editing.
- On editable maps, select a node or group and click the trash icon in the map toolbar or press `Backspace` to delete it without opening the side panel.
- Drag a node or group onto another node (top-level or nested) to turn the target into a group containing the dragged item. Whenever a group has no remaining items (by dragging, editing, deleting, or loading a map with an empty group), it automatically converts into an individual node (keeping its parent group if nested). Hold Shift while dragging to drop into open space.
- Hold Ctrl (Cmd on a Mac) while dragging a node or group to stretch the group it is in. The item stays in its group, however far you drag it, and every group around it grows too.
- Select a group to resize it by dragging its edges or corners. It never gets smaller than its contents, and the size is saved with the map. Groups you stretch or resize keep their arrangement when you add, move, or remove nodes.
- Click **Compact group**, above the selected group's top-right corner, to gather its contents, including nested groups, back into a tight arrangement. Undo brings the earlier layout back.
- Click the `+` button in the top-right corner of a node or group, or press `E` with one selected, to expand or collapse its Markdown description inline on the canvas without changing the side panel. The box grows wider and taller to show the whole description, so it never scrolls, and the map follows the cursor while you type. If it has no description yet, pressing `E` on an editable map opens the editor there so you can write one; saving it empty or discarding it closes the box. Double-click an open inline description card on an editable map to edit it in place with the rich-text Markdown editor (`Escape` or `Ctrl/Cmd+Enter` saves, even after you click elsewhere on the map, and the X button discards your changes). When you are not editing, press `Escape` to collapse open inline descriptions.
- Double-click a node or group outside its title to open its expanded view, which shows it with only its connected nodes and groups.
- Double-click the words of a node or group's title on an editable map, or press `F2` with one selected, to rename it directly on the canvas without opening the side panel (`Enter` or clicking away saves, `Escape` cancels).
- On narrow screens, Questions shares the details area above the map. Open a linked node to see its details, or close Questions to return to the panel.
- In **Q&A and notes**, the counts reflect your search. Opening a node centers it on the map, and opening a question reveals its card.

## Choosing a node’s meaning and structure

In the side panel, choose what the node represents and whether it can contain other nodes. Edits to existing nodes and groups save automatically as you edit—immediately for structure, meaning, parent group, links, attachments, and visuals, and after a short pause while typing text fields. Press `Escape` while editing a node or group to save pending edits and close the form.

Every top-level group gets its own color, and everything inside it shares that color. If two groups in a local map have the same color, or one has none saved, the app gives it an unused color and saves it when the map opens.

| Meaning | Single item | Group |
| --- | --- | --- |
| **Concept** — a general idea or category | Machine learning | Research methods, containing ideas and examples |
| **Thing** — a specific person, organization, place, or object | Ada Lovelace | OpenAI, containing people and research topics |

Either kind of group can contain concepts, things, and nested groups. Changing a node’s meaning leaves its contents and parent in place. Existing nodes default to Concept and keep their original structure.

## Nodes shared between maps

A **node** is any item on a map. A **parent** (also called a group) contains other nodes, and a **child** is a single item.

Every node on your local maps can be reused on any other local map. While you name a new node on the map, in **Questions**, or in the **New mind map** options, nodes whose names start with what you typed are suggested, ignoring capitals. Keep typing and press Enter to make a new node instead.

- A reused node is the same node on every map. Changing its name, meaning, aliases, description, Q&A, notes, links, attachments, visuals, or tags on one map changes it on all of them.
- Its position, color, parent, children, and connections belong to each map. A reused parent arrives as a single child node, without the nodes inside it.
- Deleting a reused node removes it from the current map only.
- Two nodes on one map can't have the same name, so a rename that clashes on another map is refused with a message naming that map.
- A map already open in another window shows the change after you reload it. Saving from that window keeps the newer edits.
- Copying and pasting a node, or cloning a map, makes independent copies. Demo nodes aren't suggested, because the demo is read-only.

## Node appearance

Open **Settings** and use **Nodes** to style Concepts and Things separately across your maps. Concepts start with a small constellation over contour lines. Things start with a cube over a square grid. Both keep the name centered.

Choose **None** for either the icon or the texture to use just one, or turn both off. You can also combine them with different borders, shapes, fills, colors, and labels. These preferences change how nodes look without changing what they represent.

Under **Canvas** in Settings, **Font** changes all text on the map: group titles, node names, tags and relationship labels. The side panel keeps its own font. Choose the system default or one of eight bundled fonts, including a high-legibility, a monospace, a condensed and a handwritten one. They work offline, and text in a script a font doesn’t cover, such as Cyrillic, uses the system font. Labels shrink to fit their node, and nodes keep their size and position.

To offer another font, add its `@fontsource` package, its file to `src/mapFonts.css`, its id to `src/schema/appearance.ts` and its name to `src/mapFonts.ts`.

## Connections

Open **Connections** in the side panel to see how a node or group relates to others. The three buttons in its header show the same connections as a list, as sentences or as a small diagram. Click a connection in any of them to read its explanation.

## Arrows

Arrows are thick lines you draw between any nodes or groups. They are only part of the picture: they are separate from connections, so they don't appear in the side panel, paths or filters, and they stay visible when connection lines are hidden.

- Select **Draw arrows** in the toolbar, or press **A**, then drag from one node or group to another. Drawing stays on, so one node can point to many others. Press **A** or **Esc** to stop. You can still drag empty space to move the map.
- Click an arrow to change it, whether or not drawing is on. You can point it either way, both ways or neither, make it curved or straight, solid or dotted, and set its thickness and color. Changes save automatically.
- The default color is white. In bright mode, white and other light colors are darkened so they stay readable.
- Press **Backspace** or **Delete** to remove the selected arrow. Deleting a node or group also removes its arrows.
- Arrows follow their nodes and groups as you drag, resize or pack them. Copying a group copies the arrows inside it.

## Interactive visuals

A node can carry interactive visuals: small experiments with controls, a goal to reach, a quick check and its sources. Select the node and open **Visual** in the side panel, or use the expand button beside it for a large view. In the demo, eight nodes have one, such as KV cache, Quantization and Pretraining.

To add or remove visuals on any node or group in your own maps, edit the node and use **Visuals**. They are saved as ids in the node’s optional `visuals` list, for example `"visuals": ["kv-cache"]`. The available ids are in `src/visuals/catalog.ts`. An id the app doesn’t know is kept and shown as unavailable, and `npm run validate` warns about it.

To build a new visual, add its id and name to `src/visuals/catalog.ts` and its component to `src/visuals/registry.tsx`.

## Architecture

- **Reusable Engine (`src/`):** Subject-agnostic React + TypeScript + Vite workspace with an infinite SVG canvas, Folio reading panel, category DAG filtering, personal tag editing, guided learning paths, and automatic compound grouped layout (`elkjs`).
- **Built-in Demo Dataset (`demo/ml-llm/`):** The Machine Learning & Large Language Models dataset is the only dataset persisted in git.
- **Shared nodes (`src/engine/sharedNodes.ts`):** Each map stores a full copy of its nodes, so a map folder works on its own. A node used on several maps has the same `sharedId` in each, and saving one map copies the changed fields to the others (`saveWithSharing` in `vite-plugin-kg-storage.ts`).
- **Arrows (`src/engine/arrowRoutes.ts`, `src/ArrowLayer.tsx`, `src/useArrowTool.ts`):** Drawn arrows are stored per map in `arrows.json`, apart from relationships. Their paths are worked out from the node and group boxes on screen, so their routes are never saved.
- **Visuals (`src/visuals/`):** The interactive pieces a node can list by id, available to every map.
- **Local User Datasets & State (`~/.knowledge-graph/`):** All user-created mind maps and learner state are stored locally outside the git repository (overridable via `KG_DATA_DIR`):
  - `~/.knowledge-graph/graphs/<slug>/` — local subject datasets (`subject.json`, `concepts.json`, `relationships.json`, `taxonomy.json`, optional `learning-path.json`, `layout.json` & `arrows.json`)
  - `~/.knowledge-graph/state/` — disk-backed preferences and per-map learner state (personal tags, guided path progress)
- **Companion Initialization Skill (`skills/init-mind-map/SKILL.md`):** Instructions for an AI agent to research a new topic, scaffold a canonical dataset in `~/.knowledge-graph/graphs/<slug>/`, and validate it with the CLI.

## Design Document

See [docs/design.md](docs/design.md) for the living design record (decisions D01–D16, schema rules, and open questions).

## Getting Started

```bash
npm install
npm run dev
```

## Scripts

- `npm run dev` — start the Vite dev server (with local `~/.knowledge-graph/` disk API). It uses the fast build of React and refreshes the whole page after a code change
- `npm run dev:debug` — the same server with React's debugging build, which keeps the page's state after a code change and shows React warnings, but makes the map several times slower
- `npm run build` — typecheck and build for production (static fallback bundles `demo/ml-llm/`)
- `npm run preview` — preview the production build (with local disk API)
- `npm run typecheck` — run TypeScript typechecking
- `npm run validate` — validate `demo/` and all local datasets in `~/.knowledge-graph/graphs/`
- `npm run validate -- <slug> [--check-urls]` — validate a specific dataset by slug or path
- `npx tsx scripts/<name>.test.ts` — run one of the test files in `scripts/`

### Measuring map responsiveness

The local server reads each map's files in parallel and lists maps in batches of eight. The browser downloads the bundled demo only when it needs the static fallback and loads the ELK layout engine only for automatic layout.

Pan and zoom move a padded SVG immediately. React refreshes visible nodes, label sizes and arrows when the view leaves the padding (half a screen on each side), when the zoom changes by more than 1.6 times, or when the view comes to rest. Pointing at a node dims the rest of the map only once the pointer rests for a moment, so crossing the map stays cheap.

Names grow inside their boxes as you zoom out, wrapping onto up to three lines, so they stay readable (`src/engine/labelFit.ts`). They follow the zoom on every frame without a React redraw, and when a name wraps differently its words glide to their new places (`src/MapName.tsx`). Below 16% zoom each top-level parent shows only its own name, written across its whole box. Dimmed nodes and groups use grayer colors instead of a filter, because filters blur text and slow the map down. Questions reuse name and alias patterns while you type, and notebook searches reuse sorted entries and searchable text.

With the demo freshly loaded in an isolated Playwright CLI session, skip the app tour if visible, then run `playwright-cli run-code --filename=scripts/benchmark-camera.js` in that session. Use the same browser, viewport and build for both runs. The script alternates small wheel events, discards six warmups, measures 60 updates and checks for zoom drift. It reports time to update the DOM transform and time between animation frames in milliseconds. Neither measures physical display latency.

Set `KG_DATA_DIR` to a temporary folder to run the app without touching your own maps. Coding agents should follow [AGENTS.md](AGENTS.md).
