using UnityEngine;

/// <summary>
/// Head + eye tracking (§7–§8). Eyes lead, head follows; both turn at
/// believable, personality-driven speeds and blend smoothly with the body
/// animation. Procedural rotation is clamped so it never breaks the
/// underlying skeletal animation.
/// </summary>
public class CreatureGazeController : MonoBehaviour
{
    [Header("Bones")]
    [Tooltip("Neck/head transform. Procedural gaze is applied here.")]
    public Transform headBone;
    [Tooltip("Optional spine/chest transform for subtle body counter-rotation.")]
    public Transform spineBone;
    public Transform eyeL;
    public Transform eyeR;
    [Tooltip("Eyelid / eye-scale targets for blinking (optional).")]
    public Transform eyelidL;
    public Transform eyelidR;

    [Header("Tracking")]
    public float headTrackingSpeed = 90f;   // deg/sec
    public float eyeTrackingSpeed = 240f;   // deg/sec
    [Range(0f, 1f)] public float eyeLeadAmount = 0.35f;
    [Tooltip("Max procedural head yaw/pitch from rest pose (deg). Prevents deformation.")]
    public float maxHeadAngle = 55f;
    public bool enableEyeTracking = true;
    public bool enableBlinking = true;

    [Header("Saccades & blink")]
    [Tooltip("Micro eye movements while watching (deg).")]
    public float saccadeAmount = 4f;
    public float blinkIntervalMin = 2.2f;
    public float blinkIntervalMax = 5.5f;
    public float blinkDuration = 0.12f;

    Vector3 _target = Vector3.zero;
    bool _hasTarget;
    float _nextBlink;
    float _blinkT = -1f;
    Quaternion _headRestLocal;
    Quaternion _eyeRestLocalL, _eyeRestLocalR;
    float _saccadeTimer;
    Vector2 _saccadeOffset;

    void Awake()
    {
        if (headBone != null) _headRestLocal = headBone.localRotation;
        if (eyeL != null) _eyeRestLocalL = eyeL.localRotation;
        if (eyeR != null) _eyeRestLocalR = eyeR.localRotation;
        _nextBlink = Random.Range(blinkIntervalMin, blinkIntervalMax);
    }

    /// <summary>Begin tracking a world-space point (usually the player).</summary>
    public void TrackTarget(Vector3 worldTarget) { _target = worldTarget; _hasTarget = true; }

    /// <summary>Stop tracking and ease back to rest pose (looking away, §8).</summary>
    public void LookAway() { _hasTarget = false; }

    void LateUpdate()
    {
        if (!_hasTarget) { EaseToRest(); UpdateBlink(); return; }
        UpdateEyes();
        UpdateHead();
        UpdateBlink();
    }

    void UpdateEyes()
    {
        if (!enableEyeTracking || (eyeL == null && eyeR == null)) return;
        // Saccades: tiny involuntary eye movements while watching.
        _saccadeTimer -= Time.deltaTime;
        if (_saccadeTimer <= 0f)
        {
            _saccadeTimer = Random.Range(0.15f, 0.6f);
            _saccadeOffset = new Vector2(Random.Range(-saccadeAmount, saccadeAmount),
                                         Random.Range(-saccadeAmount * 0.5f, saccadeAmount * 0.5f));
        }
        Quaternion eyeLook = Quaternion.LookRotation(
            headBone != null ? headBone.parent.InverseTransformDirection(_target - GetEyeWorldPos())
                             : _target - transform.position, Vector3.up);
        // Clamp eye rotation so eyes never leave their sockets.
        eyeLook = ClampRotation(eyeLook, 30f);
        if (eyeL != null) eyeL.localRotation = Quaternion.RotateTowards(eyeL.localRotation, eyeLook, eyeTrackingSpeed * Time.deltaTime);
        if (eyeR != null) eyeR.localRotation = Quaternion.RotateTowards(eyeR.localRotation, eyeLook, eyeTrackingSpeed * Time.deltaTime);
        // Apply saccade as a small offset on top.
        if (eyeL != null) eyeL.localRotation *= Quaternion.Euler(_saccadeOffset.y, _saccadeOffset.x, 0f);
        if (eyeR != null) eyeR.localRotation *= Quaternion.Euler(_saccadeOffset.y, _saccadeOffset.x, 0f);
    }

    void UpdateHead()
    {
        if (headBone == null) return;
        // Head follows the target but only covers (1 - eyeLead) of the angle,
        // so eyes do the fine tracking and the head does the gross movement.
        Vector3 headWorld = headBone.position;
        Vector3 toTarget = _target - headWorld;
        Quaternion worldLook = Quaternion.LookRotation(toTarget, Vector3.up);
        Quaternion parentWorld = headBone.parent != null ? headBone.parent.rotation : Quaternion.identity;
        Quaternion localLook = Quaternion.Inverse(parentWorld) * worldLook;
        localLook = ClampRotation(localLook, maxHeadAngle);
        // Blend: eyes take eyeLeadAmount, head takes the rest.
        Quaternion blended = Quaternion.Slerp(_headRestLocal, localLook, 1f - eyeLeadAmount);
        headBone.localRotation = Quaternion.RotateTowards(headBone.localRotation, blended,
                                                          headTrackingSpeed * Time.deltaTime);
        // Subtle spine counter-rotation keeps the silhouette natural (§8).
        if (spineBone != null)
        {
            Quaternion spineLook = Quaternion.Slerp(Quaternion.identity, localLook, 0.25f);
            spineBone.localRotation = Quaternion.RotateTowards(spineBone.localRotation, spineLook,
                                                               headTrackingSpeed * 0.5f * Time.deltaTime);
        }
    }

    void EaseToRest()
    {
        if (headBone != null)
            headBone.localRotation = Quaternion.RotateTowards(headBone.localRotation, _headRestLocal,
                                                              headTrackingSpeed * 0.6f * Time.deltaTime);
        if (eyeL != null) eyeL.localRotation = Quaternion.RotateTowards(eyeL.localRotation, _eyeRestLocalL, eyeTrackingSpeed * Time.deltaTime);
        if (eyeR != null) eyeR.localRotation = Quaternion.RotateTowards(eyeR.localRotation, _eyeRestLocalR, eyeTrackingSpeed * Time.deltaTime);
        if (spineBone != null) spineBone.localRotation = Quaternion.RotateTowards(spineBone.localRotation, Quaternion.identity, headTrackingSpeed * 0.4f * Time.deltaTime);
    }

    void UpdateBlink()
    {
        if (!enableBlinking) return;
        _nextBlink -= Time.deltaTime;
        if (_nextBlink <= 0f && _blinkT < 0f) _blinkT = 0f;
        if (_blinkT >= 0f)
        {
            _blinkT += Time.deltaTime;
            float k = Mathf.Clamp01(_blinkT / blinkDuration);
            float lid = Mathf.Sin(k * Mathf.PI); // 0 -> 1 -> 0
            if (eyelidL != null) eyelidL.localScale = new Vector3(1f, 1f - lid * 0.85f, 1f);
            if (eyelidR != null) eyelidR.localScale = new Vector3(1f, 1f - lid * 0.85f, 1f);
            if (_blinkT >= blinkDuration)
            {
                _blinkT = -1f;
                _nextBlink = Random.Range(blinkIntervalMin, blinkIntervalMax);
                if (eyelidL != null) eyelidL.localScale = Vector3.one;
                if (eyelidR != null) eyelidR.localScale = Vector3.one;
            }
        }
    }

    Vector3 GetEyeWorldPos() => eyeL != null ? eyeL.position : (headBone != null ? headBone.position : transform.position);

    static Quaternion ClampRotation(Quaternion q, float maxAngle)
    {
        // Clamp by limiting the angle from identity.
        float angle = 2f * Mathf.Acos(Mathf.Clamp(q.w, -1f, 1f)) * Mathf.Rad2Deg;
        if (angle <= maxAngle) return q;
        // Slerp back toward identity until within range.
        return Quaternion.Slerp(Quaternion.identity, q, maxAngle / angle);
    }
}
