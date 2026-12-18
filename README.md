# Dungeon Archive — Room Kit

**Live preview:** https://teretzdev.github.io/dungeon-room-kit/
**Download:** https://github.com/teretzdev/dungeon-room-kit/releases/latest (v1.0.0)

The dungeon map split into **15 individual rooms**, each exported as 3D geometry you can
import into Unity, plus a top-down floor plan and a JSON manifest with doorways, spawn
point and light placement. A three.js viewer previews every room and a sample layout that
joins three of them; the Unity importer builds prefabs and the same joined layout scene.

```bash
npm install
npm run build     # regenerates rooms/ from tools/rooms.mjs
npm run verify    # rebuilds and checks every file against the manifests
npm run dev       # three.js preview at http://localhost:3002
```

## Rooms

| # | Room | Category | Grid | Footprint | Shape |
|---|------|----------|------|-----------|-------|
| 01 | Long Stair Hall | Halls | 9 × 15 | 13.5 × 22.5 m | rectilinear |
| 02 | Font of the Green Star | Sanctums | 13 × 13 | 19.5 × 19.5 m | round |
| 03 | The Arcane Circle | Sanctums | 12 × 11 | 18.0 × 16.5 m | round |
| 04 | Crossroads Chamber | Halls | 11 × 11 | 16.5 × 16.5 m | rectilinear |
| 05 | Observatory of the Black Star | Sanctums | 13 × 13 | 19.5 × 19.5 m | round |
| 06 | Obsidian Hex | Chambers | 9 × 11 | 13.5 × 16.5 m | rectilinear |
| 07 | Supply Store | Utility | 8 × 7 | 12.0 × 10.5 m | rectilinear |
| 08 | Moss Grotto | Caverns | 10 × 9 | 15.0 × 13.5 m | rectilinear |
| 09 | The Ember Bath | Halls | 14 × 12 | 21.0 × 18.0 m | rectilinear |
| 10 | Crimson Descent | Sanctums | 9 × 12 | 13.5 × 18.0 m | rectilinear |
| 11 | Barracks & Mess | Utility | 10 × 9 | 15.0 × 13.5 m | rectilinear |
| 12 | Void Shaft | Caverns | 5 × 14 | 7.5 × 21.0 m | rectilinear |
| 13 | Supply Vault | Utility | 9 × 7 | 13.5 × 10.5 m | rectilinear |
| 14 | Collapsed Passage | Caverns | 11 × 9 | 16.5 × 13.5 m | rectilinear |
| 15 | Shrine Alcove | Sanctums | 7 × 8 | 10.5 × 12.0 m | rectilinear |

## What you get

```
rooms/
  rooms.json                 index of every room (schema dungeon-archive.index/2)
  sample-layout.json         three rooms joined through their 3 m doorways
  sample-layout.svg          top-down drawing of that layout
  <slug>/
    <slug>.glb               glTF 2.0 binary — geometry + PBR materials
    <slug>.obj / .mtl        Wavefront fallback (native Unity import)
    <slug>.json              manifest: grid, doors, spawn, lights, props
    <slug>-plan.svg          top-down blueprint (doors, props, scale bar)
unity/
  DungeonArchiveImporter.unitypackage   editor script, ready to import
  Editor/DungeonArchiveImporter.cs      same script as source
  README.md                  how the importer works
shots/
  rooms/<slug>.png           1280 × 900 preview renders (from npm run shots)
  contact-sheet.png          all 15 rooms on one page
LICENSE
```

Every room is modelled as separate floor / wall / prop geometry with **no textures**, so it
imports without missing-material warnings; recolour or retexture in the engine.

`rooms.json` lists every room with `doorways` — each door's `id`, `side`, `width`, centre
`position` and outward `normal` — so a script can line rooms up without opening the
per-room files. The per-room manifests hold the full data (`doors`, `lights`, `props`,
`spawn`, `unity` notes).

## Sample layout

`rooms/sample-layout.json` places three rooms on one plane and joins them doorway to
doorway:

| Room | Offset (x, z) | Rotation | Joins |
|------|---------------|----------|-------|
| Crossroads Chamber | (0, 0) | 0° | hub |
| The Ember Bath | (−18.75, −0.75) | 180° | `W2` → Crossroads `W3`, 3 m wide |
| Crimson Descent | (0, −17.25) | 0° | `S2` → Crossroads `N1`, 3 m wide |

A joined pair shares one centre point and its two door normals point at each other.
Offsets are metres; rotation is degrees clockwise seen from above. Copy a room's
manifest to add it, or reuse the same rule in a script: rotate the door position and
normal by the room's rotation, add the offset, and match the other door's centre.
`rooms/sample-layout.svg` shows the three rooms, the two joint markers (green rings) and
every open doorway. `npm run verify` re-checks that each link still lines up.

In the web preview, pick **Sample layout → Three joined rooms** to see the three rooms
placed together in 3D with their lights (the **Plan** tab shows `sample-layout.svg`).
In Unity, **Tools > Dungeon Archive > Build Sample Layout** builds the same layout as a
scene; see below.

## Unity import

**Fast path — prefabs from the manifests.**

1. Import `unity/DungeonArchiveImporter.unitypackage`
   (**Assets > Import Package > Custom Package…**).
2. Copy the kit's `rooms/` folder to `Assets/Dungeon Archive/rooms`.
3. Run **Tools > Dungeon Archive > Build Room Prefabs**.

The importer builds one prefab per room in `Assets/Dungeon Archive/Prefabs` with mesh
colliders, the manifest's point lights (`Light_L1…`), a `Spawn` marker and one trigger
box per doorway (`Door_<id>`). For `.glb` files install
[glTFast](https://docs.unity3d.com/Packages/com.unity.cloud.gltfast@latest) first; the
Package Manager picks a version that fits your editor (6.19 and newer need Unity 6;
6.18 and older work on Unity 2022.3 LTS and down to 2020.3). glTFast 4.0–5.x and
UnityGLTF also work; without a `.glb` importer the script falls back to the `.obj`,
which needs no package. To get a `NavMeshLink` on every doorway, also install
**AI Navigation** (`com.unity.ai.navigation`: 2.x on Unity 6, 1.1.x on Unity 2022.3);
without it the door triggers still build and the importer says so in its log.

4. To join rooms, run **Tools > Dungeon Archive > Build Sample Layout**. It rebuilds the
   prefabs, places the three rooms from `rooms/sample-layout.json` in a new scene
   `Assets/Dungeon Archive/Sample Layout.unity`, checks that the joined door triggers
   share a centre and face apart, and saves the scene.

Unity mirrors imported models in X, and the importer mirrors the manifest points the same
way, so the lights, door triggers and `Spawn` marker line up with the mesh. Sample-layout
offsets are mirrored in X too, and a layout rotation of `deg` becomes
`Quaternion.Euler(0, deg, 0)`, so rooms still meet. Point light intensity is set to
`intensity × 0.3` (Built-in and URP without physical light units); for URP physical light
units or HDRP use `intensity × 45` lumen, or `intensity × 3.6` candela. See
[`unity/README.md`](unity/README.md) for the full table, the light conversion and
batch-mode use.

**Manual path.**

1. Copy the room folder into `Assets/`.
2. **glTF**: install glTFast (`com.unity.cloud.gltfast`) or UnityGLTF, then drop the `.glb`
   into the scene. **OBJ**: imports with Unity's built-in model importer — no package needed.
3. Leave the import scale at **1**. One Unity unit is one metre, one grid square is 1.5 m,
   and every floor surface sits at `y = 0`, so rooms tile together on the same plane.
4. The mesh has no lights. Read `<slug>.json` → `lights[]` and place Point lights at those
   positions (`position` is metres, `intensity`, `distance`, `color` are given). Light
   intensities are tuned for the three.js preview: multiply `intensity` by 0.3 for
   Built-in or URP without physical light units, or use `intensity × 3.6` candela
   (`intensity × 45` lumen) for URP physical light units and HDRP. Adjust to taste.
5. `doors[]` gives each opening's centre, clear width and facing normal — useful for
   placing triggers, NavMesh links or doorway prefabs.
6. `spawn` is a sensible player start (`facing` is degrees clockwise from north / −Z).
7. Colliders: add a MeshCollider to the room root, or box colliders per wall. The geometry is
   made of boxes and cylinders, so a "Generate Mesh Colliders" pass stays cheap.

## Conventions

- **Units:** metres. `CELL = 1.5`, wall height `3.0`, wall thickness `0.32`, floor thickness `0.3`.
- **Origin:** room centre at `(0, 0, 0)`; floor top at `y = 0`; +Z is south, +X is east.
- **Facing:** degrees clockwise from north — `0 = −Z`, `90 = +X`, `180 = +Z`, `270 = −X`.
- **Doors:** each opening is framed with jambs and a lintel; the wall is removed through the
  full 2.5 m clear height.

## Editing and adding rooms

Room definitions live in [`tools/rooms.mjs`](tools/rooms.mjs). A room is a grid footprint,
a list of doors (cell + side + width), and a list of props:

```js
{
  slug: 'store-room',
  grid: { w: 8, h: 7 },
  kind: 'wood',
  floor: [{ x: 0, z: 0, w: 8, h: 7 }],
  overlays: [{ x: 2, z: 2, w: 1, h: 1, kind: 'water' }],
  doors: [{ x: 3, z: 0, dir: 'N', width: 1 }],
  props: [['crateStack', 6.6, 1.4, { n: 3 }], ['lantern', 4, 3.2, { y: 2.55 }]],
  lights: [{ x: 4, z: 3.2, y: 2.5, color: '#ffc27a', intensity: 26, distance: 10 }],
  spawn: { x: 4, z: 5.8, facing: 0 },
}
```

Walls are generated automatically around the footprint, with doorways cut out; round rooms
use `shape: { type: 'disc' }` plus `ringGaps` for their openings. Cell kinds are `stone`,
`wood`, `moss`, `obsidian`, `water`, `carpet` and `pit`. Prop types are listed in
[`tools/props.mjs`](tools/props.mjs).

After editing run `npm run build` — it rewrites the room folders and the preview picks the
changes up on reload. The build prints a warning when a door is not on a wall or a prop
falls outside the grid.

## Checks and renders

```bash
npm run verify       # rebuild + integrity checks (exit code 1 on any failure)
npm run shots        # re-render shots/rooms/*.png + shots/contact-sheet.png
npm run unity:pack   # rebuild unity/DungeonArchiveImporter.unitypackage from the .cs source
npm run release      # verify + build dungeon-room-kit-v<version>.zip + SHA256SUMS.txt
                     # (-- --publish also uploads the release assets and publishes the
                     # preview to gh-pages; -- --site publishes only the preview)
```

After `npm run release -- --publish`, refresh the Google Drive copies in the shared folder
**Dungeon Archive — Room Kit** (folder id `1qnuE892_MXX0X70UomMGfQjPAesDK2HP`): upload
the new release zip from the GitHub release URL (Google Drive can fetch it server-side),
remove the old zip, and replace `README.md` and `SHA256SUMS.txt` with the files from the
repo root. The release command prints these steps with the new URLs and tag when it
finishes.

`npm run verify` rebuilds the kit and checks:

- the rebuild is byte-identical (deterministic) and the build prints no warnings;
- every file named in `rooms.json` exists, and index totals match each room manifest;
- each GLB: container structure, one mesh, triangles = manifest = OBJ face count, bounds
  inside the footprint, doorways inside the footprint, spawn and lights inside the room;
- each GLB through the Khronos **glTF validator** (0 errors required);
- each OBJ: `mtllib` target exists, every `usemtl` is defined in the MTL, vertices parse;
- each floor plan is a complete SVG;
- the sample layout: every link joins two matching doors (same centre, opposite normals,
  same width) and the recorded joint position matches.

`npm run shots` starts its own Vite server on port 3092, captures each room at
1280 × 900 with headless Chrome (software WebGL) and then builds the contact sheet.
It needs Chrome or Edge (set `CHROME_PATH` if it is not in a standard place) and Python
with Pillow for the contact sheet.

## License

- Models, manifests, plans, renders and the Unity importer: **CC BY 4.0** — see [`LICENSE`](LICENSE).
- Generator and viewer code (`tools/`, `src/`, `index.html`, `vite.config.js`): **MIT** — see [`LICENSE`](LICENSE).

Attribution: "Dungeon Archive — Room Kit" by Jason James, CC BY 4.0.
