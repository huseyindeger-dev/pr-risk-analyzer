using UnityEngine;

/// <summary>
/// Environmental micro-details (§9): seeded, sensible placement of debris,
/// cables, wall damage, old labels, warning signs, broken lights, pipes and
/// damaged equipment. Deterministic seed = designed, not random clutter.
/// </summary>
public class MicroDetailSpawner : MonoBehaviour
{
    [Header("Seed & budget")]
    public int seed = 1337;
    public int debrisCount = 120;
    public int cableCount = 24;
    public int signCount = 16;

    [Header("Prefabs (assign detailed hero props)")]
    public GameObject debrisPrefab;
    public GameObject cablePrefab;
    public GameObject signPrefab;
    public GameObject pipePrefab;
    public GameObject damageDecalPrefab;

    [Header("Placement")]
    public Vector3 areaMin = new Vector3(-20f, 0f, -20f);
    public Vector3 areaMax = new Vector3(20f, 0f, 20f);
    public LayerMask groundMask = ~0;

    void Start()
    {
        var rng = new System.Random(seed);
        Spawn(debrisPrefab, debrisCount, rng, flat: true);
        Spawn(cablePrefab, cableCount, rng, flat: true);
        Spawn(signPrefab, signCount, rng, flat: false);
        Spawn(pipePrefab, 8, rng, flat: false);
        Spawn(damageDecalPrefab, 20, rng, flat: false);
    }

    void Spawn(GameObject prefab, int count, System.Random rng, bool flat)
    {
        if (prefab == null) return;
        for (int i = 0; i < count; i++)
        {
            var pos = new Vector3(
                Mathf.Lerp(areaMin.x, areaMax.x, (float)rng.NextDouble()),
                0f,
                Mathf.Lerp(areaMin.z, areaMax.z, (float)rng.NextDouble()));
            if (Physics.Raycast(pos + Vector3.up * 2f, Vector3.down, out var hit, 5f, groundMask))
                pos = hit.point;
            var go = Instantiate(prefab, pos, Quaternion.Euler(0f, (float)rng.NextDouble() * 360f, 0f));
            go.transform.SetParent(transform);
            if (flat) go.transform.rotation = Quaternion.Euler(0f, go.transform.rotation.y, 0f);
            // GPU instancing where the prefab supports it (§11).
            var rend = go.GetComponent<Renderer>();
            if (rend != null) rend.material.enableInstancing = true;
        }
    }
}
