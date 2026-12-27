using UnityEngine;
using UnityEngine.AI;

/// <summary>
/// Creature state machine (§7). The OBSERVE state is mandatory: creatures
/// watch, track, reposition when unseen, retreat when discovered, and only
/// hunt when their personality and perception justify it. The creature obeys
/// its own perception/memory limits — it never knows where the player is
/// unless it saw or heard them there.
/// </summary>
public enum CreatureState { Patrol, Observe, Investigate, Hunt, Retreat, Search, IdleWatch }

[RequireComponent(typeof(NavMeshAgent))]
public class CreatureAI : MonoBehaviour
{
    [Header("Refs")]
    public CreaturePerception perception;
    public CreatureGazeController gaze;
    public CreaturePersonality personality;
    public FlashlightController playerFlashlight;
    public Transform[] patrolPoints;
    public Transform[] observationPoints;
    public Transform[] coverPoints;

    [Header("Tuning (overridden by personality if set)")]
    public float observeDistance = 12f;
    public float observeDuration = 18f;

    public CreatureState State { get; private set; } = CreatureState.Patrol;

    NavMeshAgent _agent;
    int _patrolIndex;
    float _stateTimer;
    float _observeTimer;
    Vector3 _investigateTarget;
    bool _hasInvestigateTarget;
    float _repositionCooldown;

    void Awake()
    {
        _agent = GetComponent<NavMeshAgent>();
        if (perception == null) perception = GetComponent<CreaturePerception>();
        if (gaze == null) gaze = GetComponent<CreatureGazeController>();
        if (personality != null)
        {
            observeDistance = personality.observeDistance > 0f ? personality.observeDistance : observeDistance;
            observeDuration = personality.observeDuration > 0f ? personality.observeDuration : observeDuration;
            _agent.speed = personality.patrolSpeed;
            if (gaze != null)
            {
                gaze.headTrackingSpeed = personality.headTrackingSpeed;
                gaze.eyeTrackingSpeed = personality.eyeTrackingSpeed;
                gaze.enableEyeTracking = personality.enableEyeTracking;
                gaze.enableBlinking = personality.enableBlinking;
                gaze.eyeLeadAmount = personality.eyeLeadAmount;
            }
            if (perception != null)
            {
                perception.visionRange = personality.visionRange;
                perception.visionAngle = personality.visionAngle;
                perception.hearingRange = personality.hearingRange;
                perception.memoryDuration = personality.memoryDuration;
            }
        }
    }

    void Update()
    {
        if (perception == null) return;
        _stateTimer += Time.deltaTime;
        _repositionCooldown -= Time.deltaTime;
        bool usesVision = personality == null || !personality.ignoresVision;
        bool sees = usesVision && perception.CanSeePlayer;
        bool heard = perception.CanHearPlayer;
        bool playerLooking = perception.IsPlayerLookingAtMe();
        bool lit = playerFlashlight != null && perception.IsLitByFlashlight(playerFlashlight);

        switch (State)
        {
            case CreatureState.Patrol:
                Patrol();
                if (sees && personality != null && personality.archetype != CreatureArchetype.SoundHunter)
                    EnterObserve();
                else if (heard)
                    EnterInvestigate(perception.LastKnownPlayerPosition);
                break;

            case CreatureState.Observe:
                Observe(sees, playerLooking, lit);
                break;

            case CreatureState.Investigate:
                Investigate(sees, heard);
                break;

            case CreatureState.Hunt:
                Hunt(sees);
                break;

            case CreatureState.Retreat:
                Retreat();
                break;

            case CreatureState.Search:
                Search();
                break;

            case CreatureState.IdleWatch:
                IdleWatch(sees, playerLooking);
                break;
        }
        UpdateGaze(sees);
    }

    // --- States -----------------------------------------------------------

    void Patrol()
    {
        if (patrolPoints == null || patrolPoints.Length == 0) return;
        if (!_agent.hasPath || _agent.remainingDistance < 0.5f)
        {
            _agent.SetDestination(patrolPoints[_patrolIndex].position);
            _patrolIndex = (_patrolIndex + 1) % patrolPoints.Length;
        }
        _agent.speed = personality != null ? personality.patrolSpeed : 1.6f;
    }

    void Observe(bool sees, bool playerLooking, bool lit)
    {
        _observeTimer += Time.deltaTime;
        _agent.speed = 0f; // stand still and watch (§7)
        _agent.SetDestination(transform.position);

        bool discovered = (playerLooking && lit) || (playerLooking && _stateTimer > 2f);
        if (personality != null && personality.retreatWhenDiscovered && discovered)
        {
            EnterRetreat();
            return;
        }

        // Reposition when the player is not looking (§7): move to another
        // observation point, then continue watching from there.
        if (personality != null && personality.repositionWhenUnseen && !playerLooking
            && _repositionCooldown <= 0f && observationPoints != null && observationPoints.Length > 0)
        {
            var p = observationPoints[Random.Range(0, observationPoints.Length)];
            if (Vector3.Distance(p.position, transform.position) > 3f)
            {
                _agent.speed = personality.patrolSpeed * 1.4f;
                _agent.SetDestination(p.position);
                _repositionCooldown = 6f;
            }
        }

        // Commit to hunt only after sustained sight (personality-gated).
        if (sees && personality != null && perception.SightCommitTimer >= personality.commitTime)
        {
            EnterHunt();
            return;
        }

        // Give up: investigate last known, search cover, or resume patrol (§7).
        if (_observeTimer >= observeDuration || !sees && perception.TimeSinceLastSeen > 4f)
        {
            if (perception.HasMemoryOfPlayer) EnterInvestigate(perception.LastKnownPlayerPosition);
            else if (coverPoints != null && coverPoints.Length > 0 && Random.value < 0.5f) EnterSearch();
            else EnterPatrol();
        }
        if (personality != null && Random.value < personality.abandonObserveChance * Time.deltaTime)
            EnterPatrol();
    }

    void Investigate(bool sees, bool heard)
    {
        if (!_hasInvestigateTarget) { EnterPatrol(); return; }
        _agent.speed = personality != null ? personality.patrolSpeed * 1.6f : 2.5f;
        if (!_agent.hasPath) _agent.SetDestination(_investigateTarget);
        if (_agent.remainingDistance < 1f)
        {
            // Look around at the last-known position, then search or give up.
            gaze?.TrackTarget(_investigateTarget);
            if (_stateTimer > 3f)
            {
                if (coverPoints != null && coverPoints.Length > 0) EnterSearch();
                else EnterPatrol();
            }
        }
        if (sees && personality != null && perception.SightCommitTimer >= personality.commitTime * 0.5f)
            EnterHunt();
    }

    void Hunt(bool sees)
    {
        _agent.speed = personality != null ? personality.huntSpeed : 4.5f;
        if (sees) _agent.SetDestination(perception.LastKnownPlayerPosition);
        else if (perception.HasMemoryOfPlayer) _agent.SetDestination(perception.LastKnownPlayerPosition);
        else EnterSearch();
    }

    void Retreat()
    {
        // Move away from the player to cover, then resume watching elsewhere.
        Vector3 away = transform.position + (transform.position - perception.player.position).normalized * 8f;
        _agent.speed = personality != null ? personality.patrolSpeed * 2f : 3f;
        if (NavMesh.SamplePosition(away, out NavMeshHit hit, 5f, NavMesh.AllAreas))
            _agent.SetDestination(hit.position);
        if (!_agent.hasPath || _agent.remainingDistance < 1f) EnterObserve();
    }

    void Search()
    {
        if (coverPoints == null || coverPoints.Length == 0) { EnterPatrol(); return; }
        var p = coverPoints[Random.Range(0, coverPoints.Length)];
        _agent.speed = personality != null ? personality.patrolSpeed * 1.3f : 2f;
        _agent.SetDestination(p.position);
        if (!_agent.hasPath || _agent.remainingDistance < 1f) EnterPatrol();
    }

    void IdleWatch(bool sees, bool playerLooking)
    {
        _agent.speed = 0f;
        if (sees && playerLooking && personality != null && personality.retreatWhenDiscovered)
            EnterRetreat();
        else if (sees && personality != null && perception.SightCommitTimer >= personality.commitTime)
            EnterHunt();
        else if (_stateTimer > observeDuration) EnterPatrol();
    }

    // --- Transitions ------------------------------------------------------

    void EnterObserve() { State = CreatureState.Observe; _stateTimer = 0f; _observeTimer = 0f; }
    void EnterInvestigate(Vector3 pos) { State = CreatureState.Investigate; _stateTimer = 0f; _investigateTarget = pos; _hasInvestigateTarget = true; }
    void EnterHunt() { State = CreatureState.Hunt; _stateTimer = 0f; }
    void EnterRetreat() { State = CreatureState.Retreat; _stateTimer = 0f; }
    void EnterSearch() { State = CreatureState.Search; _stateTimer = 0f; }
    void EnterPatrol() { State = CreatureState.Patrol; _stateTimer = 0f; _hasInvestigateTarget = false; }

    void UpdateGaze(bool sees)
    {
        if (gaze == null || perception.player == null) return;
        // Sound hunters do not visually track (§7).
        if (personality != null && personality.ignoresVision) { gaze.LookAway(); return; }
        if (sees || State == CreatureState.Observe || State == CreatureState.IdleWatch)
            gaze.TrackTarget(perception.player.position + Vector3.up * 1.4f);
        else if (State == CreatureState.Investigate && _hasInvestigateTarget)
            gaze.TrackTarget(_investigateTarget);
        else
            gaze.LookAway();
    }
}
