using UnityEngine;

/// <summary>
/// Purpose-driven flicker patterns (§4). Not every light flickers randomly:
/// each pattern has an artistic/gameplay purpose (dying fluorescent,
/// emergency strobe, electrical failure, steady industrial).
/// </summary>
public enum FlickerPattern { Steady, FluorescentDying, EmergencyStrobe, ElectricalFailure, SlowPulse }

[RequireComponent(typeof(Light))]
public class FlickeringLight : MonoBehaviour
{
    public FlickerPattern pattern = FlickerPattern.FluorescentDying;
    public float baseIntensity = 2.5f;
    [Range(0f, 1f)] public float flickerAmount = 0.7f;
    [Tooltip("Seconds between failure bursts (ElectricalFailure).")]
    public float burstInterval = 7f;

    Light _light;
    float _seed;
    float _burstTimer;

    void Awake() { _light = GetComponent<Light>(); _seed = Random.Range(0f, 100f); }

    void Update()
    {
        float t = Time.time + _seed;
        float k = 1f;
        switch (pattern)
        {
            case FlickerPattern.Steady: k = 1f; break;
            case FlickerPattern.FluorescentDying:
                // Fast buzz + occasional dropouts (dying tube).
                k = 1f - flickerAmount * (0.5f + 0.5f * Mathf.Sin(t * 47f) * Mathf.Sin(t * 31f));
                if (Mathf.Sin(t * 0.7f) > 0.92f) k *= 0.25f;
                break;
            case FlickerPattern.EmergencyStrobe:
                // Slow, deliberate strobe — reads as emergency, not noise.
                k = Mathf.Sin(t * 2.2f) > 0f ? 1f : 0.08f;
                break;
            case FlickerPattern.ElectricalFailure:
                _burstTimer -= Time.deltaTime;
                if (_burstTimer <= 0f) _burstTimer = burstInterval * Random.Range(0.6f, 1.4f);
                bool inBurst = _burstTimer < 1.2f;
                k = inBurst ? Random.Range(0.1f, 1f) : 1f;
                break;
            case FlickerPattern.SlowPulse:
                k = 0.75f + 0.25f * Mathf.Sin(t * 1.1f);
                break;
        }
        _light.intensity = baseIntensity * k;
    }
}
