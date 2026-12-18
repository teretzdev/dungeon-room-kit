# Unity importer

`DungeonArchiveImporter.unitypackage` holds one editor script. It turns each room
folder into a ready prefab, and can also build a scene with the sample layout joined.

## Setup

1. Import the package: **Assets > Import Package > Custom Package…** and pick
   `DungeonArchiveImporter.unitypackage`. The script lands in
   `Assets/Dungeon Archive/Editor/DungeonArchiveImporter.cs`.
2. Copy the kit's `rooms/` folder to `Assets/Dungeon Archive/rooms`.
3. For the `.glb` models, install **glTFast** (`com.unity.cloud.gltfast`) through the
   Package Manager. The Package Manager picks the newest version your editor supports
   (6.19 and newer need Unity 6; 6.18 and older work on Unity 2022.3 LTS and down to
   2020.3). glTFast 4.0–5.x and UnityGLTF also work. The `.obj` + `.mtl` files need no
   package; the importer falls back to them when the `.glb` has no importer.
4. Optional: install **AI Navigation** (`com.unity.ai.navigation`) to get a `NavMeshLink`
   on each doorway — version 2.x on Unity 6, 1.1.x on Unity 2022.3. Without it the door
   trigger boxes still build, and the importer log says that no links were added.
5. Run **Tools > Dungeon Archive > Build Room Prefabs** (one prefab per room) or
   **Tools > Dungeon Archive > Build Sample Layout** (prefabs plus the joined 3-room scene).

Batch mode: run
`Unity -batchmode -quit -projectPath <project> -executeMethod DungeonArchiveImporter.BuildRoomPrefabs`
or `-executeMethod DungeonArchiveImporter.BuildSampleLayout`.
Both log `[Dungeon Archive] Built N of N…` (and the sample layout result) and exit
non-zero if a room or a doorway check fails.

## What each prefab gets

| Part | Source | Notes |
|------|--------|-------|
| Model | `<slug>.glb` or `<slug>.obj` | Prefab Variant of the imported model; root at 0, rotation 0, scale 1 |
| Colliders | the model meshes | One `MeshCollider` per mesh; a fitted `BoxCollider` if no mesh is found |
| `Light_L1…` | `lights[]` in `<slug>.json` | Point lights: position, colour, range (`distance`) and converted `intensity` (see Lights); shadows off |
| `Spawn` | `spawn` in `<slug>.json` | Empty marker; its forward (`+Z`) points the way the player faces |
| `Door_<id>` | `doors[]` in `<slug>.json` | Trigger box, width × 2.5 m × 0.6 m, on the floor (y = 0 to 2.5), `+Z` along the outward normal. With AI Navigation installed it also gets a `NavMeshLink`: start 0.6 m inside, end 0.6 m outside, width = doorway width, bidirectional |

Prefabs are written to `Assets/Dungeon Archive/Prefabs/<slug>.prefab`. Run the menu
item again after editing a room manifest or regenerating the kit; it overwrites the
prefabs. The build runs in a temporary preview scene, so no objects are left in the scene
you have open.

## Sample layout scene

**Tools > Dungeon Archive > Build Sample Layout** rebuilds the prefabs and then writes
`Assets/Dungeon Archive/Sample Layout.unity`:

- one prefab instance per room in `rooms/sample-layout.json`, at its `offset` and
  `rotation`, standing on y = 0;
- before saving, it checks every joined doorway: the two `Door_<id>` trigger boxes must
  share a centre (within 2 cm), their outward normals must point apart, and the widths
  must match. If a check fails the scene is not saved and the message names the doorway.

The scene has no camera or directional light: the room prefabs bring their own point
lights. Open it from the Project window, or add it to the build settings if you want to
walk through it. If a saved scene is open, the builder adds a temporary scene, saves it
and closes it again, so your open scene stays as it was.

## Lights

The manifest `intensity` values are tuned for the three.js preview, where a point light
shines with `intensity × 3.6` candela and falls off with distance to the 1.9 power. The
preview also adds a directional key light, a fill light and ambient light. Unity uses
other units:

| Renderer | Point light intensity to use | How |
|----------|------------------------------|-----|
| Built-in | manifest × **0.3** | The importer already stores this value |
| URP, physical light units off | manifest × **0.3** (same prefab value) | URP uses inverse-square falloff, so the pool of light is tighter and dimmer at range; raise the value for large rooms or lower it for small ones |
| URP, physical light units on | manifest × **45** lumen | Or switch the light unit to candela and use manifest × **3.6** |
| HDRP | manifest × **45** lumen | Or candela, manifest × **3.6** |

`range` is the manifest `distance` in metres. The Built-in value was checked by rendering
the built prefabs in Unity 6000.3 with a dim flat ambient colour (no directional light):
the room brightness is close to the web preview. To change the scale for all rooms, edit
`LightIntensityScale` in the script and run the prefab build again, or edit the light on
the prefab. To make a physical-units project match, multiply the manifest `intensity` by
45 and replace the tacked-on value; the manifest is the source of truth.

## Coordinates

The kit is authored in a right-handed, Y-up space, the same as glTF and the three.js
preview (X east, Z south, Y up). Unity is left-handed, and the model importers convert
by negating X and flipping the triangle winding: Unity's OBJ importer, glTFast 4.0+ and
UnityGLTF all do this. The script mirrors the manifest points the same way (`x → −x`),
including door normals and the `Spawn` direction, so lights, doors and the spawn marker
line up with the imported mesh. The room looks left-right reversed next to the web
preview, which is normal for Unity imports.

Sample-layout placements follow the same rule: a kit offset `(x, z)` becomes Unity
`(−x, 0, z)`, and a kit rotation of `deg` degrees clockwise from above becomes
`Quaternion.Euler(0, deg, 0)`. For example the Ember Bath (kit offset −18.75, −0.75,
rotation 180°) sits at Unity (18.75, 0, −0.75) with rotation 180°, and its `W2` doorway
trigger meets the Crossroads `W3` trigger at exactly the same world point, facing the
other way. The scene builds the layout from the same `rooms/sample-layout.json` the web
preview uses.

## Notes

- One Unity unit is one metre. Floor tops sit at `y = 0`, so placed rooms line up on
  the same plane.
- The script only uses editor APIs present since Unity 2018.3 (`AssetDatabase`,
  `PrefabUtility`, `JsonUtility`, `EditorSceneManager`, `SceneManager`). No runtime scripts
  are required. glTFast and AI Navigation are optional; they are found at run time.
- Prefabs are Prefab Variants of the model file: a re-import of the `.glb`/`.obj` flows
  into the prefab, and the added lights, markers and colliders stay.
- Tested with Unity 6000.3.22f1, glTFast 6.22.0 and AI Navigation 2.0.17: in batch
  mode the `.glb` path built all 15 prefabs with 28 NavMeshLinks, the sample layout
  scene was built and both joined doorways matched (0.0000 m gap, opposite normals), and
  the prefab, collider, light, marker and nav-link checks passed. In the editor GUI the
  package imported from **Assets > Import Package > Custom Package…**, and **Build Room
  Prefabs** and **Build Sample Layout** both ran from the Tools menu and produced the
  prefabs and the open scene.
- Not yet run in Unity 2022.3 LTS: the script uses the same editor APIs there, and the
  older `NavMeshLink` (AI Navigation 1.1.x) path compiles, but no 2022.3 editor was
  available to run it.
- Source of the package: `unity/Editor/DungeonArchiveImporter.cs`. Rebuild the package
  with `npm run unity:pack`.
