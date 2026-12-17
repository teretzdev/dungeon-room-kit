// Dungeon Archive — Room Kit: builds Unity prefabs from the exported room folders.
//
// Setup:
//   1. Import DungeonArchiveImporter.unitypackage (or copy this file to Assets/Dungeon Archive/Editor/).
//   2. Copy the kit's rooms/ folder to Assets/Dungeon Archive/rooms.
//   3. For the .glb models install glTFast (com.unity.cloud.gltfast); the .obj needs no package.
//   4. Run Tools > Dungeon Archive > Build Room Prefabs.
//
// Each prefab gets mesh colliders, point lights, a Spawn marker and one trigger
// box per doorway, all placed from <slug>.json. Nothing is changed in the source models.

using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEngine;

public static class DungeonArchiveImporter
{
    private const string DefaultRoomsRoot = "Assets/Dungeon Archive/rooms";
    private const string PrefabFolder = "Assets/Dungeon Archive/Prefabs";

    [Serializable]
    private class RoomManifest
    {
        public string slug;
        public string name;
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
        public string side;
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

    [MenuItem("Tools/Dungeon Archive/Build Room Prefabs")]
    public static void BuildRoomPrefabs()
    {
        string roomsRoot = FindRoomsRoot();
        if (roomsRoot == null)
        {
            EditorUtility.DisplayDialog(
                "Dungeon Archive",
                "No room kit found.\n\nCopy the kit's rooms/ folder to:\n" + DefaultRoomsRoot,
                "OK");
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

            try
            {
                RoomManifest manifest = JsonUtility.FromJson<RoomManifest>(jsonAsset.text);

                // The .glb only loads when glTFast (or UnityGLTF) is installed; otherwise use the .obj.
                GameObject source = AssetDatabase.LoadAssetAtPath<GameObject>(dir + "/" + slug + ".glb");
                if (source == null) source = AssetDatabase.LoadAssetAtPath<GameObject>(dir + "/" + slug + ".obj");
                if (source == null)
                {
                    problems.Add(slug + ": no importable model. Install glTFast for the .glb, or keep the .obj next to the manifest.");
                    continue;
                }

                GameObject root = (GameObject)PrefabUtility.InstantiatePrefab(source);
                root.name = slug;
                root.transform.position = Vector3.zero;
                root.transform.rotation = Quaternion.identity;

                AddColliders(root);
                AddLights(root, manifest);
                AddSpawn(root, manifest);
                AddDoors(root, manifest);

                PrefabUtility.SaveAsPrefabAsset(root, PrefabFolder + "/" + slug + ".prefab");
                UnityEngine.Object.DestroyImmediate(root);
                built++;
            }
            catch (Exception e)
            {
                problems.Add(slug + ": " + e.Message);
            }
        }

        AssetDatabase.SaveAssets();
        AssetDatabase.Refresh();

        string summary = "Built " + built + " of " + total + " room prefabs in " + PrefabFolder + ".";
        if (problems.Count > 0) summary += "\n\n" + string.Join("\n", problems.ToArray());
        Debug.Log("[Dungeon Archive] " + summary);
        EditorUtility.DisplayDialog("Dungeon Archive", summary, "OK");
    }

    private static string FindRoomsRoot()
    {
        if (AssetDatabase.IsValidFolder(DefaultRoomsRoot)) return DefaultRoomsRoot;
        foreach (string guid in AssetDatabase.FindAssets("rooms t:Folder"))
        {
            string p = AssetDatabase.GUIDToAssetPath(guid);
            if (Path.GetFileName(p) == "rooms" && File.Exists(p + "/rooms.json")) return p;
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

    private static void AddColliders(GameObject root)
    {
        MeshFilter[] filters = root.GetComponentsInChildren<MeshFilter>(true);
        if (filters.Length == 0)
        {
            root.AddComponent<BoxCollider>();
            return;
        }
        foreach (MeshFilter filter in filters)
        {
            if (filter.sharedMesh == null) continue;
            if (filter.GetComponent<MeshCollider>() != null) continue;
            MeshCollider collider = filter.gameObject.AddComponent<MeshCollider>();
            collider.sharedMesh = filter.sharedMesh;
        }
    }

    private static void AddLights(GameObject root, RoomManifest manifest)
    {
        if (manifest.lights == null) return;
        foreach (LightDef def in manifest.lights)
        {
            if (def.position == null || def.position.Length < 3) continue;
            GameObject go = new GameObject("Light_" + def.id);
            go.transform.SetParent(root.transform, false);
            go.transform.localPosition = new Vector3(def.position[0], def.position[1], def.position[2]);
            Light light = go.AddComponent<Light>();
            light.type = LightType.Point;
            light.range = def.distance;
            light.intensity = def.intensity; // tuned for the three.js preview; adjust for your pipeline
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
        go.transform.localPosition = new Vector3(manifest.spawn.x, manifest.spawn.y, manifest.spawn.z);
        // The kit measures facing clockwise from north (-Z); Unity's forward is +Z.
        go.transform.localRotation = Quaternion.Euler(0f, 180f - manifest.spawn.facing, 0f);
    }

    private static void AddDoors(GameObject root, RoomManifest manifest)
    {
        if (manifest.doors == null) return;
        foreach (DoorDef def in manifest.doors)
        {
            if (def.position == null || def.position.Length < 3) continue;
            if (def.normal == null || def.normal.Length < 3) continue;
            GameObject go = new GameObject("Door_" + def.id);
            go.transform.SetParent(root.transform, false);
            go.transform.localPosition = new Vector3(def.position[0], def.position[1], def.position[2]);
            Vector3 normal = new Vector3(def.normal[0], def.normal[1], def.normal[2]);
            if (normal.sqrMagnitude > 0.0001f)
            {
                go.transform.localRotation = Quaternion.LookRotation(normal.normalized, Vector3.up);
            }
            BoxCollider box = go.AddComponent<BoxCollider>();
            box.isTrigger = true;
            box.size = new Vector3(def.width, 2.5f, 0.6f);
        }
    }
}
