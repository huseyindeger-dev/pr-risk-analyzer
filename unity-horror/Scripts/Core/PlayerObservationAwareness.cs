using UnityEngine;

/// <summary>
/// Surfaces subtle "something is watching me" clues (§7) without constantly
/// exposing the creature: a distant silhouette, a head movement at the edge
/// of visibility, a creature vanishing behind a doorway, eye contact before
/// it turns away. Uncertainty is the horror.
/// </summary>
public class PlayerObservationAwareness : MonoBehaviour
{
    [Header("Refs")]
    public CreatureAI[] creatures;
    public Camera playerCamera;

    [Header("Clue tuning")]
    [Tooltip("Max distance at which a silhouette clue can appear.")]
    public float clueDistance = 25f;
    [Tooltip("Seconds of sustained eye contact before the creature breaks gaze.")]
    public float eyeContactBreakTime = 1.5f;
    [Tooltip("Minimum seconds between clues (do not spam).")]
    public float clueCooldown = 20f;

    public event System.Action<string> OnClue;

    float _cooldown;
    float _eyeContactTimer;

    void Update()
    {
        _cooldown -= Time.deltaTime;
        if (creatures == null || playerCamera == null) return;
        foreach (var c in creatures)
        {
            if (c == null || c.perception == null) continue;
            float dist = Vector3.Distance(transform.position, c.transform.position);
            if (dist > clueDistance) continue;

            bool playerLooking = c.perception.IsPlayerLookingAtMe(0.85f);
            bool creatureWatching = c.State == CreatureState.Observe || c.State == CreatureState.IdleWatch;

            // Eye-contact beat: creature holds gaze, then turns away (§7).
            if (creatureWatching && playerLooking)
            {
                _eyeContactTimer += Time.deltaTime;
                if (_eyeContactTimer >= eyeContactBreakTime)
                {
                    c.gaze?.LookAway();
                    _eyeContactTimer = 0f;
                    EmitClue("Eye contact. It looked away first.");
                }
            }
            else _eyeContactTimer = 0f;

            if (_cooldown > 0f) continue;
            // Distant silhouette clue: creature is visible but far / at FOV edge.
            if (creatureWatching && c.perception.CanSeePlayer && dist > 10f)
            {
                EmitClue("A silhouette. Motionless. Watching.");
                _cooldown = clueCooldown;
            }
            // Vanish clue: creature was observed, now gone behind cover.
            else if (creatureWatching && !c.perception.HasLineOfSight && dist < 15f && Random.value < 0.002f)
            {
                EmitClue("Something moved behind the doorway.");
                _cooldown = clueCooldown;
            }
        }
    }

    void EmitClue(string text) => OnClue?.Invoke(text);
}
