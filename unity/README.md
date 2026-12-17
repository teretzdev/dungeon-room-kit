# Unity importer

`DungeonArchiveImporter.unitypackage` holds one editor script. It turns each room
folder into a ready prefab.

## Setup

1. Import the package: **Assets > Import Package > Custom Package…** and pick
   `DungeonArchiveImporter.unitypackage`. The script lands in
   `Assets/Dungeon Archive/Editor/DungeonArchiveImporter.cs`.
2. Copy the kit's `rooms/` folder to `Assets/Dungeon Archive/rooms`.
3. For the `.glb` models, install **glTFast** (`com.unity.cloud.gltfast`) through the
   Package Manager. The `.obj` + `.mtl` files need no package; the importer falls back
   to them when the `.glb` has no importer.
4. Run **Tools > Dungeon Archive > Build Room Prefabs**.

## What each prefab gets

| Part | Source | Notes |
|------|--------|-------|
| Model | `<slug>.glb` or `<slug>.obj` | Nested prefab of the imported model, scale 1 |
| Colliders | the model meshes | One `MeshCollider` per mesh; a `BoxCollider` if no mesh is found |
| `Light_L1…` | `lights[]` in `<slug>.json` | Point lights: position, colour, range (`distance`) and `intensity` |
| `Spawn` | `spawn` in `<slug>.json` | Empty marker; its forward (`+Z`) points the way the player faces |
| `Door_<id>` | `doors[]` in `<slug>.json` | Trigger box, width × 2.5 m × 0.6 m, `+Z` along the outward normal |

Prefabs are written to `Assets/Dungeon Archive/Prefabs/<slug>.prefab`. Run the menu
item again after editing a room manifest or regenerating the kit; it overwrites the
prefabs.

## Notes

- One Unity unit is one metre. Floor tops sit at `y = 0`, so placed rooms line up on
  the same plane.
- Light intensities come from the three.js preview and may look too bright or too dim
  in your render pipeline; edit the prefab or the values in `tools/rooms.mjs`.
- The script only uses always-present editor APIs (`AssetDatabase`, `PrefabUtility`,
  `JsonUtility`). No runtime scripts and no extra packages are required.
- Source of the package: `unity/Editor/DungeonArchiveImporter.cs`. Rebuild the package
  with `npm run unity:pack`.
