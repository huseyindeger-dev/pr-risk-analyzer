using UnityEngine;

/// <summary>
/// Physically convincing flashlight (§5): adjustable intensity/angle,
/// distance attenuation, smooth toggle, battery drain, low-battery flicker,
/// shadow casting (toggleable to avoid excessive real-time shadow cost),
/// and a volumetric-like cone mesh synced to the beam.
/// </summary>
[RequireComponent(typeof(SpotLight))]
public class FlashlightController : MonoBehaviour
{
    [Header("Beam")]
    public float beamAngle = 32f;        // degrees (full cone)
    public float beamDistance = 28f;     // metres
    public float intensity = 3.2f;       // URP physical-ish units
    public float falloff = 1.6f;         // attenuation curve exponent
    public bool castShadows = true;
    public Color beamColor = new Color(1f, 0.96f, 0.88f);

    [Header("Battery")]
    public float batteryCapacity = 100f;
    public float drainPerSecond = 1.2f;
    public float flickerThreshold = 18f; // below this, flicker begins
    public bool IsOn { get; private set; }
    public float Battery { get; private set; } = 100f;

    [Header("Cone mesh (volumetric-like)")]
    public Mesh coneMesh;
    public Material coneMaterial;
    MeshFilter _coneFilter;
    float _toggleBlend; // 0..1 smooth on/off

    SpotLight _light;

    void Awake()
    {
        _light = GetComponent<SpotLight>();
        _light.spotAngle = beamAngle;
        _light.range = beamDistance;
        _light.intensity = 0f;
        _light.color = beamColor;
        _light.shadows = castShadows ? LightShadows.Soft : LightShadows.None;
        Battery = batteryCapacity;
        BuildCone();
    }

    void BuildCone()
    {
        var go = new GameObject("FlashlightCone");
        go.transform.SetParent(transform, false);
        _coneFilter = go.AddComponent<MeshFilter>();
        var renderer = go.AddComponent<MeshRenderer>();
        renderer.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        renderer.receiveShadows = false;
        _coneFilter.mesh = coneMesh != null ? coneMesh : BuildConeMesh();
        renderer.material = coneMaterial != null ? coneMaterial : DefaultConeMaterial();
    }

    static Mesh BuildConeMesh()
    {
        // Open cone along +Z (light forward), apex at origin.
        int radial = 24, rings = 6;
        var mesh = new Mesh();
        var verts = new System.Collections.Generic.List<Vector3>();
        var uvs = new System.Collections.Generic.List<Vector2>();
        var tris = new System.Collections.Generic.List<int>();
        verts.Add(Vector3.zero); uvs.Add(new Vector2(0, 0));
        for (int r = 1; r <= rings; r++)
        {
            float t = r / (float)rings;
            float radius = Mathf.Tan(16f * Mathf.Deg2Rad) * beamDistance * t;
            for (int i = 0; i <= radial; i++)
            {
                float a = i / (float)radial * Mathf.PI * 2f;
                verts.Add(new Vector3(Mathf.Cos(a) * radius, Mathf.Sin(a) * radius, beamDistance * t));
                uvs.Add(new Vector2(i / (float)radial, t));
            }
        }
        for (int r = 0; r < rings; r++)
        {
            int baseA = r == 0 ? 0 : 1 + (r - 1) * (radial + 1);
            int baseB = 1 + r * (radial + 1);
            for (int i = 0; i < radial; i++)
            {
                if (r == 0) { tris.Add(0); tris.Add(baseB + i); tris.Add(baseB + i + 1); }
                else
                {
                    tris.Add(baseA + i); tris.Add(baseB + i); tris.Add(baseB + i + 1);
                    tris.Add(baseA + i); tris.Add(baseB + i + 1); tris.Add(baseA + i + 1);
                }
            }
        }
        mesh.SetVertices(verts); mesh.SetUVs(uvs); mesh.SetTriangles(tris, 0);
        mesh.RecalculateNormals();
        return mesh;
    }

    static Material DefaultConeMaterial()
    {
        var shader = Shader.Find("Horror/FlashlightCone");
        var mat = new Material(shader != null ? shader : Shader.Find("Unlit/Transparent"));
        mat.SetColor("_Tint", new Color(1f, 0.97f, 0.9f, 0.10f));
        return mat;
    }

    void Update()
    {
        // Smooth activation/deactivation (§5).
        _toggleBlend = Mathf.MoveTowards(_toggleBlend, IsOn ? 1f : 0f, Time.deltaTime * 6f);
        float flicker = 1f;
        if (IsOn && Battery < flickerThreshold)
            flicker = 0.55f + 0.45f * Mathf.Abs(Mathf.Sin(Time.time * 37f) * Mathf.Sin(Time.time * 13.7f));
        _light.intensity = intensity * _toggleBlend * flicker;
        _light.spotAngle = beamAngle;
        _light.range = beamDistance;
        if (_coneFilter != null)
        {
            _coneFilter.gameObject.SetActive(_toggleBlend > 0.01f);
            _coneFilter.GetComponent<Renderer>().material.SetFloat("_Intensity", _toggleBlend * flicker);
        }
        if (IsOn)
        {
            Battery = Mathf.Max(0f, Battery - drainPerSecond * Time.deltaTime);
            if (Battery <= 0f) SetOn(false);
        }
    }

    public void Toggle() => SetOn(!IsOn);
    public void SetOn(bool on) { if (on && Battery <= 0f) return; IsOn = on; }
    public void SetIntensity(float v) => intensity = Mathf.Clamp(v, 0f, 8f);
    public void SetBeamAngle(float deg) => beamAngle = Mathf.Clamp(deg, 10f, 70f);
    public void Recharge(float amount = 100f) => Battery = Mathf.Clamp(Battery + amount, 0f, batteryCapacity);
}
