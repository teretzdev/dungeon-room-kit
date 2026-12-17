# Unity importer

`DungeonArchiveImporter.unitypackage` holds one editor script. It turns each room
folder into a ready prefab.

## Setup

1. Import the package: **Assets > Import Package > Custom Package…** and pick
   `DungeonArchiveImporter.unitypackage`. The script lands in
   `Assets/Dungeon Archive/Editor/DungeonArchiveImporter.cs`.
2. Copy the kit's `rooms/` folder to `Assets/Dungeon Archive/rooms`.
3. For the `.glb` models, install **glTFast** (`com.unity.cloud.gltfast`, version 4.0
   or newer) through the Package Manager. The `.obj` + `.mtl` files need no package;
   the importer falls back to them when the `.glb` has no importer.
4. Run **Tools > Dungeon Archive > Build Room Prefabs**.

Batch mode: run
`Unity -batchmode -quit -projectPath <project> -executeMethod DungeonArchiveImporter.BuildRoomPrefabs`.
It logs `[Dungeon Archive] Built N of N…` and exits non-zero if a room fails.

## What each prefab gets

| Part | Source | Notes |
|------|--------|-------|
| Model | `<slug>.glb` or `<slug>.obj` | Prefab Variant of the imported model; root at 0, rotation 0, scale 1 |
| Colliders | the model meshes | One `MeshCollider` per mesh; a fitted `BoxCollider` if no mesh is found |
| `Light_L1…` | `lights[]` in `<slug>.json` | Point lights: position, colour, range (`distance`) and `intensity`; shadows off |
| `Spawn` | `spawn` in `<slug>.json` | Empty marker; its forward (`+Z`) points the way the player faces |
| `Door_<id>` | `doors[]` in `<slug>.json` | Trigger box, width × 2.5 m × 0.6 m, on the floor (y = 0 to 2.5), `+Z` along the outward normal |

Prefabs are written to `Assets/Dungeon Archive/Prefabs/<slug>.prefab`. Run the menu
item again after editing a room manifest or regenerating the kit; it overwrites the
prefabs. The build runs in a temporary preview scene, so no objects are left in the scene
you have open.

## Coordinates

The kit is authored in a right-handed, Y-up space, the same as glTF and the three.js
preview (X east, Z south, Y up). Unity is left-handed, and the model importers convert
by negating X and flipping the triangle winding: Unity's OBJ importer, glTFast 4.0+ and
UnityGLTF all do this. The script mirrors the manifest points the same way (`x → −x`),
including door normals and the `Spawn` direction, so lights, doors and the spawn marker
line up with the imported mesh. The room looks left-right reversed next to the web
preview, which is normal for Unity imports.

## Notes

- One Unity unit is one metre. Floor tops sit at `y = 0`, so placed rooms line up on
  the same plane.
- Light intensities come from the three.js preview and may look too bright or too dim
  in your render pipeline; edit the prefab or the values in `tools/rooms.mjs`.
- The script only uses editor APIs present since Unity 2018.3 (`AssetDatabase`,
  `PrefabUtility`, `JsonUtility`, `EditorSceneManager`). No runtime scripts and no
  packages are required. With glTFast, use 4.0 or newer (older versions rotated the
  model 180° around Y instead of mirroring X).
- Prefabs are Prefab Variants of the model file: a re-import of the `.glb`/`.obj` flows
  into the prefab, and the added lights, markers and colliders stay.
- Tested in batch mode with Unity 6000.3.22f1 and glTFast 6.22.0: the `.glb` path and
  the `.obj` fallback both built all 15 prefabs, and the marker checks passed.
- Source of the package: `unity/Editor/DungeonArchiveImporter.cs`. Rebuild the package
  with `npm run unity:pack`.
