// Dungeon Archive — Room Kit: builds Unity prefabs from the exported room folders.
//
// Setup:
//   1. Import DungeonArchiveImporter.unitypackage (or copy this file to Assets/Dungeon Archive/Editor/).
//   2. Copy the kit's rooms/ folder to Assets/Dungeon Archive/rooms.
//   3. Optional: install glTFast (com.unity.cloud.gltfast 4.0 or newer) to use the .glb
//      models; without it the importer falls back to the .obj files, which need no package.
//   4. Run Tools > Dungeon Archive > Build Room Prefabs.
//      Batch mode: Unity -batchmode -quit -projectPath <project>
//                  -executeMethod DungeonArchiveImporter.BuildRoomPrefabs
//
// Each prefab gets mesh colliders, point lights, a Spawn marker and one trigger
// box per doorway, all placed from <slug>.json. Nothing is changed in the source models.
//
// Coordinates: the kit is authored in a right-handed, Y-up space (the same as glTF and
// the three.js preview). Unity's OBJ importer, glTFast 4+ and UnityGLTF all convert that
// to Unity's left-handed space by negating X. The manifest points, door normals and
// spawn facing are converted in the same way, so the markers line up with the mesh.

using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

public static class DungeonArchiveImporter
{
    private const string DefaultRoomsRoot = "Assets/Dungeon Archive/rooms";
    private const string PrefabFolder = "Assets/Dungeon Archive/Prefabs";
    private const float DoorHeight = 2.5f;
    private const float DoorDepth = 0.6f;

    // Fields are filled by JsonUtility, not by code.
#pragma warning disable 0649
    [Serializable]
    private class RoomManifest
    {
        public SpawnPoint spawn;
        public DoorDef[] doors;
        public LightDef[] lights;
    }

    [Serializable]
    private class SpawnPoint
    {
        public float x;
        public float y;
        public float z;
        public float facing;
    }

    [Serializable]
    private class DoorDef
    {
        public string id;
        public float width;
        public float[] position;
        public float[] normal;
    }

    [Serializable]
    private class LightDef
    {
        public string id;
        public string color;
        public float intensity;
        public float distance;
        public float[] position;
    }
#pragma warning restore 0649

    [MenuItem("Tools/Dungeon Archive/Build Room Prefabs")]
    public static void BuildRoomPrefabs()
    {
        AssetDatabase.Refresh(); // pick up a rooms/ folder copied into the project while Unity was open
        string roomsRoot = FindRoomsRoot();
        if (roomsRoot == null)
        {
            Finish("No room kit found. Copy the kit's rooms/ folder to " + DefaultRoomsRoot + ".", true);
            return;
        }

        EnsureFolder(PrefabFolder);

        int built = 0;
        int total = 0;
        List<string> problems = new List<string>();

        foreach (string dir in AssetDatabase.GetSubFolders(roomsRoot))
        {
            string slug = Path.GetFileName(dir);
            string jsonPath = dir + "/" + slug + ".json";
            TextAsset jsonAsset = AssetDatabase.LoadAssetAtPath<TextAsset>(jsonPath);
            if (jsonAsset == null) continue; // not a room folder
            total++;

            string prefabPath = PrefabFolder + "/" + slug + ".prefab";
            Scene previewScene = EditorSceneManager.NewPreviewScene();
            GameObject root = null;
            try
            {
                RoomManifest manifest = JsonUtility.FromJson<RoomManifest>(jsonAsset.text);
                if (manifest == null) throw new Exception("manifest is empty or not valid JSON");

                // The .glb loads when an importer for it is installed (glTFast 4+ or UnityGLTF);
                // otherwise fall back to the .obj, which Unity imports natively.
                GameObject source = AssetDatabase.LoadAssetAtPath<GameObject>(dir + "/" + slug + ".glb");
                if (source == null) source = AssetDatabase.LoadAssetAtPath<GameObject>(dir + "/" + slug + ".obj");
                if (source == null)
                {
                    problems.Add(slug + ": no importable model. Install glTFast for the .glb, or keep the .obj next to the manifest.");
                    continue;
                }

                // Build in an isolated preview scene so no build objects are left in the open scene.
#if UNITY_2022_2_OR_NEWER
                root = PrefabUtility.InstantiatePrefab(source, previewScene) as GameObject;
#else
                root = PrefabUtility.InstantiatePrefab(source) as GameObject;
                if (root != null) EditorSceneManager.MoveGameObjectToScene(root, previewScene);
#endif
                if (root == null) throw new Exception("could not instantiate " + source.name);

                root.name = slug;
                root.transform.position = Vector3.zero;
                root.transform.rotation = Quaternion.identity;
                root.transform.localScale = Vector3.one;

                AddColliders(root);
                AddLights(root, manifest);
                AddSpawn(root, manifest);
                AddDoors(root, manifest);

                bool success;
                GameObject saved = PrefabUtility.SaveAsPrefabAsset(root, prefabPath, out success);
                if (!success || saved == null) throw new Exception("could not save " + prefabPath);
                built++;
            }
            catch (Exception e)
            {
                problems.Add(slug + ": " + e.Message);
            }
            finally
            {
                if (root != null) UnityEngine.Object.DestroyImmediate(root);
                EditorSceneManager.ClosePreviewScene(previewScene);
            }
        }

        AssetDatabase.SaveAssets();
        AssetDatabase.Refresh();

        string summary = "Built " + built + " of " + total + " room prefabs in " + PrefabFolder + ".";
        if (problems.Count > 0) summary += "\n\n" + string.Join("\n", problems.ToArray());
        Finish(summary, problems.Count > 0);
    }

    private static void Finish(string message, bool isError)
    {
        Debug.Log("[Dungeon Archive] " + message);
        if (Application.isBatchMode)
        {
            // Throw so automated runs get a non-zero exit code.
            if (isError) throw new Exception("[Dungeon Archive] " + message);
            return;
        }
        EditorUtility.DisplayDialog("Dungeon Archive", message, "OK");
    }

    private static string FindRoomsRoot()
    {
        if (AssetDatabase.IsValidFolder(DefaultRoomsRoot)) return DefaultRoomsRoot;
        foreach (string guid in AssetDatabase.FindAssets("rooms t:Folder"))
        {
            string p = AssetDatabase.GUIDToAssetPath(guid);
            if (Path.GetFileName(p) == "rooms" && AssetDatabase.LoadAssetAtPath<TextAsset>(p + "/rooms.json") != null) return p;
        }
        return null;
    }

    private static void EnsureFolder(string folder)
    {
        if (AssetDatabase.IsValidFolder(folder)) return;
        string parent = Path.GetDirectoryName(folder).Replace("\\", "/");
        string leaf = Path.GetFileName(folder);
        if (!AssetDatabase.IsValidFolder(parent)) EnsureFolder(parent);
        AssetDatabase.CreateFolder(parent, leaf);
    }

    // Kit space is right-handed, as in glTF. Unity is left-handed. OBJ import, glTFast 4+
    // and UnityGLTF all convert by negating X and flipping the triangle winding.
    private static Vector3 KitPoint(float[] p)
    {
        return new Vector3(-p[0], p[1], p[2]);
    }

    private static Vector3 KitDirection(float[] n)
    {
        return new Vector3(-n[0], n[1], n[2]);
    }

    private static void AddColliders(GameObject root)
    {
        MeshFilter[] filters = root.GetComponentsInChildren<MeshFilter>(true);
        bool any = false;
        foreach (MeshFilter filter in filters)
        {
            if (filter.sharedMesh == null) continue;
            any = true;
            if (filter.GetComponent<MeshCollider>() != null) continue;
            MeshCollider collider = filter.gameObject.AddComponent<MeshCollider>();
            collider.sharedMesh = filter.sharedMesh;
        }
        if (any) return;

        // Fallback for models without a usable MeshFilter: one box around all renderers.
        BoxCollider box = root.GetComponent<BoxCollider>();
        if (box == null) box = root.AddComponent<BoxCollider>();
        Renderer[] renderers = root.GetComponentsInChildren<Renderer>(true);
        if (renderers.Length == 0) return;
        Bounds bounds = renderers[0].bounds;
        for (int i = 1; i < renderers.Length; i++) bounds.Encapsulate(renderers[i].bounds);
        // The root sits at the origin with identity rotation and scale 1.
        box.center = root.transform.InverseTransformPoint(bounds.center);
        box.size = bounds.size;
    }

    private static void AddLights(GameObject root, RoomManifest manifest)
    {
        if (manifest.lights == null) return;
        foreach (LightDef def in manifest.lights)
        {
            if (def == null || def.position == null || def.position.Length < 3) continue;
            GameObject go = new GameObject("Light_" + def.id);
            go.transform.SetParent(root.transform, false);
            go.transform.localPosition = KitPoint(def.position);
            Light light = go.AddComponent<Light>();
            light.type = LightType.Point;
            light.range = Mathf.Max(0.01f, def.distance);
            light.intensity = Mathf.Max(0f, def.intensity); // tuned for the three.js preview; adjust for your pipeline
            light.shadows = LightShadows.None; // many small point lights; enable shadows per light if needed
            Color color;
            if (!string.IsNullOrEmpty(def.color) && ColorUtility.TryParseHtmlString(def.color, out color))
            {
                light.color = color;
            }
        }
    }

    private static void AddSpawn(GameObject root, RoomManifest manifest)
    {
        if (manifest.spawn == null) return;
        GameObject go = new GameObject("Spawn");
        go.transform.SetParent(root.transform, false);
        go.transform.localPosition = new Vector3(-manifest.spawn.x, manifest.spawn.y, manifest.spawn.z);
        // Kit facing is degrees clockwise from north (-Z). Mirror the direction into Unity
        // space the same way as the points, then aim the marker's +Z along it.
        float rad = manifest.spawn.facing * Mathf.Deg2Rad;
        Vector3 dir = new Vector3(-Mathf.Sin(rad), 0f, -Mathf.Cos(rad));
        if (dir.sqrMagnitude > 0.0001f)
        {
            go.transform.localRotation = Quaternion.LookRotation(dir.normalized, Vector3.up);
        }
    }

    private static void AddDoors(GameObject root, RoomManifest manifest)
    {
        if (manifest.doors == null) return;
        foreach (DoorDef def in manifest.doors)
        {
            if (def == null || def.position == null || def.position.Length < 3) continue;
            if (def.normal == null || def.normal.Length < 3) continue;
            GameObject go = new GameObject("Door_" + def.id);
            go.transform.SetParent(root.transform, false);
            go.transform.localPosition = KitPoint(def.position);
            Vector3 normal = KitDirection(def.normal);
            if (normal.sqrMagnitude > 0.0001f)
            {
                Vector3 n = normal.normalized;
                if (Mathf.Abs(n.y) < 0.99f) // LookRotation is undefined when the normal is vertical
                {
                    go.transform.localRotation = Quaternion.LookRotation(n, Vector3.up);
                }
            }
            BoxCollider box = go.AddComponent<BoxCollider>();
            box.isTrigger = true;
            // The manifest point is on the floor at the doorway centre; lift the box so it spans y = 0..2.5.
            box.center = new Vector3(0f, DoorHeight * 0.5f, 0f);
            box.size = new Vector3(Mathf.Max(0.1f, def.width), DoorHeight, DoorDepth);
        }
    }
}
