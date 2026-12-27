using UnityEngine;

/// <summary>
/// What the creature can actually perceive (§7). The creature NEVER has
/// perfect knowledge: it only knows what its vision cone, line of sight,
/// hearing and decaying memory tell it.
/// </summary>
[RequireComponent(typeof(Collider))]
public class CreaturePerception : MonoBehaviour
{
    [Header("Refs")]
    public Transform player;
    public LayerMask obstacleMask = ~0;
    public LayerMask playerMask = ~0;

    [Header("Vision")]
    public float visionRange = 30f;
    public float visionAngle = 100f;
    public float eyeHeight = 1.6f;

    [Header("Hearing")]
    public float hearingRange = 18f;

    [Header("Memory")]
    public float memoryDuration = 12f;

    // --- Runtime state (read by CreatureAI / GazeController) ---
    public bool CanSeePlayer { get; private set; }
    public bool CanHearPlayer { get; private set; }
    public bool HasLineOfSight { get; private set; }
    public Vector3 LastKnownPlayerPosition { get; private set; }
    public float TimeSinceLastSeen { get; private set; } = float.MaxValue;
    public float SightCommitTimer { get; private set; }

    /// <summary>True while the player is looking at this creature (dot-product test).</summary>
    public bool IsPlayerLookingAtMe(float minDot = 0.92f)
    {
        if (player == null || Camera.main == null) return false;
        Vector3 toCreature = (transform.position + Vector3.up * eyeHeight) - Camera.main.transform.position;
        float dist = toCreature.magnitude;
        if (dist > 60f) return false;
        Vector3 camForward = Camera.main.transform.forward;
        float dot = Vector3.Dot(camForward, toCreature.normalized);
        // Wider cone when close, tighter when far — feels natural.
        float threshold = Mathf.Lerp(minDot, 0.75f, Mathf.Clamp01(1f - dist / 15f));
        return dot > threshold;
    }

    /// <summary>True if a flashlight beam is currently aimed at this creature.</summary>
    public bool IsLitByFlashlight(FlashlightController flashlight, float minDot = 0.85f)
    {
        if (flashlight == null || !flashlight.IsOn) return false;
        Vector3 fromLight = transform.position - flashlight.transform.position;
        float dist = fromLight.magnitude;
        if (dist > flashlight.beamDistance) return false;
        float dot = Vector3.Dot(flashlight.transform.forward, fromLight.normalized);
        return dot > minDot;
    }

    void Update()
    {
        if (player == null) return;
        UpdateVision();
        UpdateHearing();
        UpdateMemory();
    }

    void UpdateVision()
    {
        Vector3 eye = transform.position + Vector3.up * eyeHeight;
        Vector3 toPlayer = player.position + Vector3.up * 1.4f - eye;
        float dist = toPlayer.magnitude;
        CanSeePlayer = false; HasLineOfSight = false;

        if (dist > visionRange) return;
        // FOV cone test.
        float angle = Vector3.Angle(transform.forward, toPlayer.normalized);
        if (angle > visionAngle * 0.5f) return;
        // Line-of-sight raycast (obstacles block vision).
        if (Physics.Raycast(eye, toPlayer.normalized, dist, obstacleMask)) return;

        HasLineOfSight = true;
        CanSeePlayer = true;
        LastKnownPlayerPosition = player.position;
        TimeSinceLastSeen = 0f;
        SightCommitTimer += Time.deltaTime;
    }

    void UpdateHearing()
    {
        if (player == null) { CanHearPlayer = false; return; }
        float dist = Vector3.Distance(transform.position, player.position);
        // Hearing is gated by player noise (set via PlayerNoise component or
        // a simple velocity check here). Silent crouch = not heard.
        bool playerMoving = player.GetComponent<Rigidbody>()?.velocity.magnitude > 0.5f
                            || Input.GetAxis("Vertical") != 0f || Input.GetAxis("Horizontal") != 0f;
        CanHearPlayer = dist < hearingRange && playerMoving;
        if (CanHearPlayer && !CanSeePlayer)
        {
            // Sound hunters investigate noise, but only know the rough area.
            LastKnownPlayerPosition = player.position;
            TimeSinceLastSeen = 0f;
        }
    }

    void UpdateMemory()
    {
        if (!CanSeePlayer && TimeSinceLastSeen < float.MaxValue)
            TimeSinceLastSeen += Time.deltaTime;
        if (!CanSeePlayer) SightCommitTimer = 0f;
        // Memory expires: the creature forgets and returns to patrol (§7).
        if (TimeSinceLastSeen > memoryDuration)
            LastKnownPlayerPosition = transform.position;
    }

    public bool HasMemoryOfPlayer => TimeSinceLastSeen <= memoryDuration;
}
