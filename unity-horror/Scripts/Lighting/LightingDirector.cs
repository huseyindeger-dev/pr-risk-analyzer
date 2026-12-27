using UnityEngine;

/// <summary>
/// Cinematic lighting direction (§4): storytelling events, dark zones,
/// distant silhouettes. Pairs with baked GI + mixed lighting (see
/// Docs/LightingGuide.md). Every event has a purpose — no random flicker spam.
/// </summary>
public class LightingDirector : MonoBehaviour
{
    [Header("Zones")]
    public Light[] fluorescentLights;
    public Light[] emergencyLights;
    public Light[] maintenanceLights;

    [Header("Events")]
    public void TriggerPowerFailure(float duration = 4f) => StartCoroutine(PowerFailure(duration));
    public void TriggerEmergencyMode(bool on)
    {
        if (emergencyLights != null) foreach (var l in emergencyLights) if (l) l.enabled = on;
        if (fluorescentLights != null) foreach (var l in fluorescentLights) if (l) l.enabled = !on;
    }

    System.Collections.IEnumerator PowerFailure(float duration)
    {
        var all = new System.Collections.Generic.List<Light>();
        if (fluorescentLights != null) all.AddRange(fluorescentLights);
        if (maintenanceLights != null) all.AddRange(maintenanceLights);
        var saved = new System.Collections.Generic.Dictionary<Light, float>();
        foreach (var l in all) if (l) saved[l] = l.intensity;
        // Stutter out, hold dark, stutter back — a clear beat, not noise.
        for (int i = 0; i < 5; i++) { SetAll(all, i % 2 == 0 ? 0f : 0.4f); yield return new WaitForSeconds(0.08f); }
        SetAll(all, 0f);
        yield return new WaitForSeconds(duration);
        for (int i = 0; i < 5; i++) { SetAll(all, i % 2 == 0 ? 0.3f : 1f); yield return new WaitForSeconds(0.1f); }
        foreach (var kv in saved) if (kv.Key) kv.Key.intensity = kv.Value;
    }

    static void SetAll(System.Collections.Generic.List<Light> lights, float k)
    {
        foreach (var l in lights) if (l) l.intensity = l.intensity * 0f + k * 2.5f;
    }
}
