using UnityEngine;

/// <summary>
/// Creature archetypes. Observation behaviour MUST depend on personality (§7):
/// not every creature watches, and not every watcher uses vision.
/// </summary>
public enum CreatureArchetype
{
    /// <summary>Watches for a long time, follows at a distance, rarely commits.</summary>
    Stalker,
    /// <summary>Stares while defending an area; will not leave its territory.</summary>
    Territorial,
    /// <summary>Motionless observer; watches, then ambushes. High patience.</summary>
    AmbushPredator,
    /// <summary>Sound hunter. No visual tracking at all — hearing only.</summary>
    SoundHunter
}

/// <summary>
/// Tuning profile for one creature. Create via Assets > Create > Horror > Creature Personality.
/// </summary>
[CreateAssetMenu(menuName = "Horror/Creature Personality", fileName = "CreaturePersonality")]
public class CreaturePersonality : ScriptableObject
{
    [Header("Archetype")]
    public CreatureArchetype archetype = CreatureArchetype.Stalker;

    [Header("Observation (§7)")]
    [Tooltip("How long the creature may watch before deciding to act or abandon.")]
    public float observeDuration = 18f;
    [Tooltip("Preferred distance while observing. 0 = use AI default.")]
    public float observeDistance = 12f;
    [Tooltip("Move to a new observation point when the player is not looking.")]
    public bool repositionWhenUnseen = true;
    [Tooltip("Retreat when the player looks directly at it / shines a light on it.")]
    public bool retreatWhenDiscovered = true;
    [Tooltip("Chance per second to abandon observation and resume patrol.")]
    [Range(0f, 1f)] public float abandonObserveChance = 0.02f;

    [Header("Gaze (§7–§8)")]
    [Tooltip("Max head turn speed (deg/sec). Different creatures track at different speeds.")]
    public float headTrackingSpeed = 90f;
    [Tooltip("Max eye-only turn speed (deg/sec). Eyes lead, head follows.")]
    public float eyeTrackingSpeed = 240f;
    [Tooltip("Enable independent eye direction (anatomy permitting).")]
    public bool enableEyeTracking = true;
    [Tooltip("Enable natural blinking.")]
    public bool enableBlinking = true;
    [Tooltip("How much of the gaze blend is eyes vs. head (0=head only, 1=eyes only).")]
    [Range(0f, 1f)] public float eyeLeadAmount = 0.35f;

    [Header("Perception (§7)")]
    public float visionRange = 30f;
    [Tooltip("Full field-of-view angle in degrees.")]
    public float visionAngle = 100f;
    public float hearingRange = 18f;
    [Tooltip("Memory decay (seconds) before last-known position is forgotten.")]
    public float memoryDuration = 12f;
    [Tooltip("If true, the creature never uses vision (SoundHunter).")]
    public bool ignoresVision;

    [Header("Hunting")]
    public float huntSpeed = 4.5f;
    public float patrolSpeed = 1.6f;
    [Tooltip("Seconds of continuous sight required before committing to Hunt.")]
    public float commitTime = 1.2f;

    public static CreaturePersonality CreateDefault(CreatureArchetype type)
    {
        var p = CreateInstance<CreaturePersonality>();
        p.archetype = type;
        switch (type)
        {
            case CreatureArchetype.Stalker:
                p.observeDuration = 30f; p.observeDistance = 14f;
                p.headTrackingSpeed = 70f; p.eyeTrackingSpeed = 200f;
                p.repositionWhenUnseen = true; p.retreatWhenDiscovered = true;
                p.commitTime = 2.5f; break;
            case CreatureArchetype.Territorial:
                p.observeDuration = 12f; p.observeDistance = 8f;
                p.headTrackingSpeed = 110f; p.eyeTrackingSpeed = 260f;
                p.repositionWhenUnseen = false; p.retreatWhenDiscovered = false;
                p.commitTime = 0.8f; break;
            case CreatureArchetype.AmbushPredator:
                p.observeDuration = 45f; p.observeDistance = 16f;
                p.headTrackingSpeed = 45f; p.eyeTrackingSpeed = 160f;
                p.repositionWhenUnseen = true; p.retreatWhenDiscovered = true;
                p.commitTime = 3.5f; break;
            case CreatureArchetype.SoundHunter:
                p.ignoresVision = true; p.enableEyeTracking = false;
                p.observeDuration = 0f; p.hearingRange = 26f;
                p.headTrackingSpeed = 60f; break;
        }
        return p;
    }
}
