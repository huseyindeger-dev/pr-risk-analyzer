using UnityEngine;

/// <summary>
/// LOD with hysteresis (§2): LOD0 close / LOD1 mid / LOD2 far, plus shadow
/// LOD. Hysteresis bands prevent visible popping when crossing a boundary.
/// Attach to hero assets; pair with Unity LODGroup + occlusion culling (§11).
/// </summary>
[RequireComponent(typeof(LODGroup))]
public class LODController : MonoBehaviour
{
    [Tooltip("Hysteresis (metres) around each LOD boundary.")]
    public float hysteresis = 2f;
    public Transform cameraTransform;

    LODGroup _group;
    int _current = -1;

    void Awake()
    {
        _group = GetComponent<LODGroup>();
        if (cameraTransform == null) cameraTransform = Camera.main != null ? Camera.main.transform : null;
    }

    void Update()
    {
        if (_group == null || cameraTransform == null) return;
        float dist = Vector3.Distance(transform.position, cameraTransform.position);
        var lods = _group.GetLODs();
        int target = lods.Length - 1;
        for (int i = 0; i < lods.Length; i++)
        {
            float screenRel = lods[i].screenRelativeTransitionHeight;
            // Convert screen-relative height to an approximate distance band.
            float band = (1f - screenRel) * 40f;
            float effective = band + (_current == i ? hysteresis : -hysteresis);
            if (dist < effective) { target = i; break; }
        }
        if (target != _current)
        {
            _current = target;
            // Shadow LOD: LOD2 casts no shadows (§2).
            for (int i = 0; i < lods.Length; i++)
                foreach (var r in lods[i].renderers)
                    if (r != null) r.shadowCastingMode = i >= 2
                        ? UnityEngine.Rendering.ShadowCastingMode.Off
                        : UnityEngine.Rendering.ShadowCastingMode.On;
        }
    }
}
