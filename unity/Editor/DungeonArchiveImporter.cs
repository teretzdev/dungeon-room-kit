// Dungeon Archive — Room Kit: builds Unity prefabs from the exported room folders,
// plus a scene that joins the rooms of the sample layout.
//
// Setup:
//   1. Import DungeonArchiveImporter.unitypackage (or copy this file to Assets/Dungeon Archive/Editor/).
//   2. Copy the kit's rooms/ folder to Assets/Dungeon Archive/rooms.
//   3. Optional: install glTFast (com.unity.cloud.gltfast 6.0 or newer for the .glb models;
//      older glTFast 4+ and UnityGLTF work too). Without a .glb importer the script falls back
//      to the .obj files, which need no package.
//   4. Run Tools > Dungeon Archive > Build Room Prefabs  (one prefab per room)
//      or   Tools > Dungeon Archive > Build Sample Layout (prefabs + a joined 3-room scene).
//      Batch mode: Unity -batchmode -quit -projectPath <project>
//                  -executeMethod DungeonArchiveImporter.BuildRoomPrefabs
//                  -executeMethod DungeonArchiveImporter.BuildSampleLayout
//
// Each prefab gets mesh colliders, point lights, a Spawn marker, one trigger box per
// doorway and, when the AI Navigation package is installed, a NavMeshLink on each door.
// Nothing is changed in the source models.
//
// Coordinates: the kit is authored in a right-handed, Y-up space (the same as glTF and
// the three.js preview). Unity's OBJ importer, glTFast 4+ and UnityGLTF all convert that
// to Unity's left-handed space by negating X. The manifest points, door normals and
// spawn facing are converted in the same way, so the markers line up with the mesh.
// Sample-layout offsets are mirrored the same way, and a layout rotation of +deg
// (clockwise seen from above in the kit) becomes Quaternion.Euler(0, deg, 0) in Unity.

using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

public static class DungeonArchiveImporter
{
    private const string DefaultRoomsRoot = "Assets/Dungeon Archive/rooms";
    private const string PrefabFolder = "Assets/Dungeon Archive/Prefabs";
    private const string SampleLayoutScene = "Assets/Dungeon Archive/Sample Layout.unity";
    private const float DoorHeight = 2.5f;
    private const float DoorDepth = 0.6f;
    // A NavMeshLink runs from 0.6 m inside the doorway to 0.6 m outside it.
    private const float NavLinkOffset = 0.6f;

    // The manifest light intensities are tuned for the three.js preview (candela x 3.6,
    // decay 1.9). Unity's Built-in and URP (unitless) lights use a different scale, so the
    // importer multiplies by this factor. See unity/README.md for URP physical units and
    // HDRP (where a point light is set in lumens: manifest intensity x 45).
    public const float LightIntensityScale = 0.3f;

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

    [Serializable]
    private class LayoutManifest
    {
        public LayoutRoom[] rooms;
        public LayoutLink[] links;
    }

    [Serializable]
    private class LayoutRoom
    {
        public string slug;
        public float[] offset;
        public float rotation;
    }

    [Serializable]
    private class LayoutLink
    {
        public LayoutDoor a;
        public LayoutDoor b;
        public float width;
    }

    [Serializable]
    private class LayoutDoor
    {
        public string slug;
        public string door;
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

        int built;
        int total;
        List<string> problems;
        string navNote;
        BuildAllPrefabs(roomsRoot, out built, out total, out problems, out navNote);

        AssetDatabase.SaveAssets();
        AssetDatabase.Refresh();

        string summary = "Built " + built + " of " + total + " room prefabs in " + PrefabFolder + ".";
        if (!string.IsNullOrEmpty(navNote)) summary += "\n" + navNote;
        if (problems.Count > 0) summary += "\n\n" + string.Join("\n", problems.ToArray());
        Finish(summary, problems.Count > 0);
    }

    [MenuItem("Tools/Dungeon Archive/Build Sample Layout")]
    public static void BuildSampleLayout()
    {
        AssetDatabase.Refresh();
        string roomsRoot = FindRoomsRoot();
        if (roomsRoot == null)
        {
            Finish("No room kit found. Copy the kit's rooms/ folder to " + DefaultRoomsRoot + ".", true);
            return;
        }

        // Rebuild the prefabs first so the scene always matches the current models and manifests.
        int built;
        int total;
        List<string> problems;
        string navNote;
        BuildAllPrefabs(roomsRoot, out built, out total, out problems, out navNote);
        AssetDatabase.SaveAssets();

        TextAsset layoutAsset = AssetDatabase.LoadAssetAtPath<TextAsset>(roomsRoot + "/sample-layout.json");
        if (layoutAsset == null)
        {
            Finish("Could not find " + roomsRoot + "/sample-layout.json next to rooms.json.", true);
            return;
        }

        LayoutManifest layout = null;
        try
        {
            layout = JsonUtility.FromJson<LayoutManifest>(layoutAsset.text);
        }
        catch (Exception e)
        {
            problems.Add("layout: sample-layout.json is not valid JSON (" + e.Message + ")");
        }
        if (layout == null || layout.rooms == null || layout.rooms.Length == 0)
        {
            if (layout != null || problems.Count == 0) problems.Add("layout: sample-layout.json has no rooms");
            Finish(JoinProblems(problems), true);
            return;
        }

        // Build in a fresh scene. If the open scene is saved, build additively and close it again
        // so the user's scene stays as it was. An untitled scene cannot be left open while a new
        // scene is added, so in that case (and in batch mode) build in a single new scene and
        // leave the saved sample layout open.
        bool additive = true;
        for (int i = 0; i < SceneManager.sceneCount; i++)
        {
            if (string.IsNullOrEmpty(SceneManager.GetSceneAt(i).path)) additive = false;
        }
        if (!additive && !Application.isBatchMode)
        {
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
        }
        Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, additive ? NewSceneMode.Additive : NewSceneMode.Single);
        List<GameObject> instances = new List<GameObject>();
        try
        {
            foreach (LayoutRoom room in layout.rooms)
            {
                if (room == null || string.IsNullOrEmpty(room.slug)) continue;
                string prefabPath = PrefabFolder + "/" + room.slug + ".prefab";
                GameObject prefab = AssetDatabase.LoadAssetAtPath<GameObject>(prefabPath);
                if (prefab == null)
                {
                    problems.Add("layout: no prefab for room \"" + room.slug + "\" (expected " + prefabPath + ")");
                    continue;
                }

#if UNITY_2022_2_OR_NEWER
                GameObject instance = PrefabUtility.InstantiatePrefab(prefab, scene) as GameObject;
#else
                GameObject instance = PrefabUtility.InstantiatePrefab(prefab) as GameObject;
                if (instance != null) EditorSceneManager.MoveGameObjectToScene(instance, scene);
#endif
                if (instance == null)
                {
                    problems.Add("layout: could not instantiate " + room.slug);
                    continue;
                }

                float ox = room.offset != null && room.offset.Length > 1 ? room.offset[0] : 0f;
                float oz = room.offset != null && room.offset.Length > 1 ? room.offset[1] : 0f;
                // Mirror X into Unity space; see the coordinate note at the top of this file.
                instance.transform.position = new Vector3(-ox, 0f, oz);
                instance.transform.rotation = Quaternion.Euler(0f, room.rotation, 0f);
                instances.Add(instance);
            }

            // Check every joined doorway the same way the browser verifier does: the two
            // trigger boxes must share a centre and their outward normals must point apart.
            int checkedLinks = 0;
            if (layout.links != null)
            {
                foreach (LayoutLink link in layout.links)
                {
                    if (link == null || link.a == null || link.b == null) continue;
                    checkedLinks++;
                    Transform a = FindDoor(instances, link.a.slug, "Door_" + link.a.door);
                    Transform b = FindDoor(instances, link.b.slug, "Door_" + link.b.door);
                    string label = link.a.slug + "/" + link.a.door + " -> " + link.b.slug + "/" + link.b.door;
                    if (a == null || b == null)
                    {
                        problems.Add("layout " + label + ": missing doorway trigger");
                        continue;
                    }
                    BoxCollider boxA = a.GetComponent<BoxCollider>();
                    BoxCollider boxB = b.GetComponent<BoxCollider>();
                    if (boxA == null || boxB == null)
                    {
                        problems.Add("layout " + label + ": doorway has no BoxCollider");
                        continue;
                    }
                    Vector3 ca = a.TransformPoint(boxA.center);
                    Vector3 cb = b.TransformPoint(boxB.center);
                    float gap = Vector2.Distance(new Vector2(ca.x, ca.z), new Vector2(cb.x, cb.z));
                    float facing = Vector3.Dot(a.forward, b.forward);
                    if (gap > 0.02f)
                    {
                        problems.Add("layout " + label + ": doorways are " + gap.ToString("0.00") + " m apart");
                    }
                    if (facing > -0.99f)
                    {
                        problems.Add("layout " + label + ": doorways do not face each other (dot " + facing.ToString("0.00") + ")");
                    }
                    if (Mathf.Abs(boxA.size.x - boxB.size.x) > 0.01f)
                    {
                        problems.Add("layout " + label + ": door widths differ (" + boxA.size.x + " m vs " + boxB.size.x + " m)");
                    }
                }
            }

            bool saved = false;
            string span = "";
            if (problems.Count == 0)
            {
                if (instances.Count > 0)
                {
                    Bounds bounds = RendererBounds(instances[0]);
                    for (int i = 1; i < instances.Count; i++) bounds.Encapsulate(RendererBounds(instances[i]));
                    span = ", spanning " + bounds.size.x.ToString("0.0") + " × " + bounds.size.z.ToString("0.0") + " m";
                }
                EnsureFolder("Assets/Dungeon Archive");
                saved = EditorSceneManager.SaveScene(scene, SampleLayoutScene);
                if (!saved) problems.Add("layout: could not save " + SampleLayoutScene);
            }

            string summary = "Built the sample layout: " + instances.Count + " rooms, " + checkedLinks
                + " joined doorways checked" + span + ".\nSaved " + SampleLayoutScene
                + (additive ? ". Open it from the Project window." : ".");
            if (!string.IsNullOrEmpty(navNote)) summary += "\n" + navNote;
            if (problems.Count > 0) summary = JoinProblems(problems);
            Finish(summary, problems.Count > 0 || !saved);
        }
        finally
        {
            if (additive && scene.IsValid()) EditorSceneManager.CloseScene(scene, true);
        }
    }

    private static string JoinProblems(List<string> problems)
    {
        return "The sample layout was not saved:\n\n" + string.Join("\n", problems.ToArray());
    }

    private static Bounds RendererBounds(GameObject root)
    {
        Renderer[] renderers = root.GetComponentsInChildren<Renderer>(true);
        if (renderers.Length == 0) return new Bounds(root.transform.position, Vector3.zero);
        Bounds bounds = renderers[0].bounds;
        for (int i = 1; i < renderers.Length; i++) bounds.Encapsulate(renderers[i].bounds);
        return bounds;
    }

    private static Transform FindDoor(List<GameObject> instances, string slug, string doorName)
    {
        foreach (GameObject instance in instances)
        {
            if (instance.name != slug) continue;
            foreach (Transform t in instance.GetComponentsInChildren<Transform>(true))
            {
                if (t.name == doorName) return t;
            }
        }
        return null;
    }

    // Returns the prefab problems; navNote always describes what happened with the NavMeshLinks.
    private static List<string> BuildAllPrefabs(string roomsRoot, out int built, out int total, out List<string> problems, out string navNote)
    {
        EnsureFolder(PrefabFolder);

        built = 0;
        total = 0;
        int navLinksAdded = 0;
        bool navLinkFailed = false;
        problems = new List<string>();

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
                AddDoors(root, manifest, ref navLinksAdded, ref navLinkFailed);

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

        if (GetNavMeshLinkType() == null)
        {
            navNote = "AI Navigation package not found: Door_<id> triggers have no NavMeshLink. "
                + "Install com.unity.ai.navigation, then run the build again to add the links.";
        }
        else if (navLinkFailed)
        {
            navNote = "Could not add a NavMeshLink component to the Door_<id> triggers (unexpected AI Navigation API).";
        }
        else
        {
            navNote = "Added " + navLinksAdded + " NavMeshLink components to the Door_<id> triggers.";
        }
        return problems;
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
            // Unity's Built-in and URP (unitless) lights use a different scale from the
            // three.js preview; see the comment on LightIntensityScale.
            light.intensity = Mathf.Max(0f, def.intensity * LightIntensityScale);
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

    private static void AddDoors(GameObject root, RoomManifest manifest, ref int navLinksAdded, ref bool navLinkFailed)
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
            float width = Mathf.Max(0.1f, def.width);
            BoxCollider box = go.AddComponent<BoxCollider>();
            box.isTrigger = true;
            // The manifest point is on the floor at the doorway centre; lift the box so it spans y = 0..2.5.
            box.center = new Vector3(0f, DoorHeight * 0.5f, 0f);
            box.size = new Vector3(width, DoorHeight, DoorDepth);

            // Optional: a NavMeshLink across the doorway when the AI Navigation package is present.
            // Its +Z axis is the outward normal, so startPoint is inside the room and endPoint is outside.
            if (AddNavMeshLink(go, width, ref navLinkFailed)) navLinksAdded++;
        }
    }

    private static Type navMeshLinkType;
    private static bool navMeshLinkTypeChecked;

    private static Type GetNavMeshLinkType()
    {
        if (navMeshLinkTypeChecked) return navMeshLinkType;
        navMeshLinkTypeChecked = true;
        // AI Navigation 1.x and 2.x (com.unity.ai.navigation) use Unity.AI.Navigation.NavMeshLink;
        // older Unity versions had a built-in UnityEngine.AI.NavMeshLink.
        string[] names = { "Unity.AI.Navigation.NavMeshLink", "UnityEngine.AI.NavMeshLink" };
        foreach (Assembly asm in AppDomain.CurrentDomain.GetAssemblies())
        {
            foreach (string name in names)
            {
                Type type = null;
                try
                {
                    type = asm.GetType(name, false);
                }
                catch (Exception)
                {
                    continue;
                }
                if (type != null && typeof(Component).IsAssignableFrom(type))
                {
                    navMeshLinkType = type;
                    return navMeshLinkType;
                }
            }
        }
        return navMeshLinkType;
    }

    private static bool AddNavMeshLink(GameObject door, float width, ref bool failed)
    {
        Type type = GetNavMeshLinkType();
        if (type == null) return false;
        try
        {
            Component link = door.AddComponent(type);
            SetLinkMember(link, "startPoint", new Vector3(0f, 0f, -NavLinkOffset));
            SetLinkMember(link, "endPoint", new Vector3(0f, 0f, NavLinkOffset));
            SetLinkMember(link, "width", width);
            SetLinkMember(link, "bidirectional", true);
            TrySetLinkMember(link, "activated", true); // AI Navigation 2.x only; 1.x links are always active
            return true;
        }
        catch (Exception e)
        {
            if (!failed) Debug.LogWarning("[Dungeon Archive] Could not configure NavMeshLink on " + door.name + ": " + e.Message);
            failed = true;
            return false;
        }
    }

    private static bool TrySetLinkMember(object target, string name, object value)
    {
        Type type = target.GetType();
        PropertyInfo property = type.GetProperty(name, BindingFlags.Public | BindingFlags.Instance);
        if (property != null && property.CanWrite)
        {
            property.SetValue(target, value, null);
            return true;
        }
        FieldInfo field = type.GetField(name, BindingFlags.Public | BindingFlags.Instance);
        if (field != null)
        {
            field.SetValue(target, value);
            return true;
        }
        return false;
    }

    private static void SetLinkMember(object target, string name, object value)
    {
        Type type = target.GetType();
        PropertyInfo property = type.GetProperty(name, BindingFlags.Public | BindingFlags.Instance);
        if (property != null && property.CanWrite)
        {
            property.SetValue(target, value, null);
            return;
        }
        FieldInfo field = type.GetField(name, BindingFlags.Public | BindingFlags.Instance);
        if (field != null)
        {
            field.SetValue(target, value);
            return;
        }
        throw new Exception("NavMeshLink has no writable member \"" + name + "\"");
    }
}
