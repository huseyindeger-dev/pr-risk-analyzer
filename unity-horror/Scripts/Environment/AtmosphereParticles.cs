using UnityEngine;

/// <summary>
/// Polished, budgeted VFX (§10): dust, floating debris, sparks, electrical
/// discharge, steam. Emission is capped and scaled — no particle spam.
/// </summary>
public class AtmosphereParticles : MonoBehaviour
{
    public ParticleSystem dust;
    public ParticleSystem sparks;
    public ParticleSystem steam;
    public ParticleSystem discharge;

    [Header("Budget")]
    [Tooltip("Global emission multiplier. Keep <= 1 for performance.")]
    [Range(0f, 1f)] public float emissionScale = 0.6f;

    void Start()
    {
        Apply(dust, 400); Apply(sparks, 60); Apply(steam, 120); Apply(discharge, 30);
    }

    void Apply(ParticleSystem ps, int max)
    {
        if (ps == null) return;
        var main = ps.main;
        main.maxParticles = Mathf.RoundToInt(max * emissionScale);
        var emission = ps.emission;
        emission.rateOverTime = emission.rateOverTime.constant * emissionScale;
    }

    /// <summary>Trigger a short spark burst (equipment failure, §10).</summary>
    public void BurstSparks(int count = 20)
    {
        if (sparks != null) sparks.Emit(new ParticleSystem.EmitParams { count = count });
    }

    /// <summary>Trigger an electrical discharge flash + particles.</summary>
    public void Discharge()
    {
        if (discharge != null) discharge.Play();
        BurstSparks(10);
    }
}
