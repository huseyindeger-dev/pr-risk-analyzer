using UnityEngine;

/// <summary>
/// URP Lit material presets (§3). One method per surface so painted metal,
/// rusted metal, bare steel, concrete, plastic, glass, rubber, wood, fabric
/// and biological surfaces read differently under the same light.
/// Textures: 2K hero / 1K ordinary / 4K selective (see Docs/AssetPipeline.md).
/// </summary>
public static class MaterialPresets
{
    static Material Make(string name, Color albedo, float metallic, float roughness,
                         Texture2D albedoTex = null, Texture2D normalTex = null,
                         Texture2D maskTex = null)
    {
        var shader = Shader.Find("Universal Render Pipeline/Lit");
        var mat = new Material(shader) { name = name };
        mat.SetColor("_BaseColor", albedo);
        mat.SetFloat("_Metallic", metallic);
        mat.SetFloat("_Smoothness", 1f - roughness);
        if (albedoTex != null) mat.SetTexture("_BaseMap", albedoTex);
        if (normalTex != null) mat.SetTexture("_BumpMap", normalTex);
        if (maskTex != null) mat.SetTexture("_MetallicMap", maskTex);
        return mat;
    }

    public static Material PaintedMetal(Color paint, Texture2D a = null, Texture2D n = null)
        => Make("PaintedMetal", paint, 0.25f, 0.45f, a, n);
    public static Material RustedMetal(Texture2D a = null, Texture2D n = null)
        => Make("RustedMetal", new Color(0.35f, 0.22f, 0.14f), 0.15f, 0.9f, a, n);
    public static Material BareSteel(Texture2D a = null, Texture2D n = null)
        => Make("BareSteel", new Color(0.55f, 0.57f, 0.6f), 0.9f, 0.35f, a, n);
    public static Material Concrete(Texture2D a = null, Texture2D n = null)
        => Make("Concrete", new Color(0.5f, 0.5f, 0.48f), 0.0f, 0.95f, a, n);
    public static Material Plastic(Color c, Texture2D a = null)
        => Make("Plastic", c, 0.0f, 0.6f, a);
    public static Material Rubber(Texture2D a = null)
        => Make("Rubber", new Color(0.08f, 0.08f, 0.08f), 0.0f, 0.95f, a);
    public static Material Wood(Texture2D a = null, Texture2D n = null)
        => Make("Wood", new Color(0.4f, 0.28f, 0.16f), 0.0f, 0.8f, a, n);
    public static Material Fabric(Color c, Texture2D a = null)
        => Make("Fabric", c, 0.0f, 1.0f, a);
    public static Material Biological(Texture2D a = null, Texture2D n = null)
        => Make("Biological", new Color(0.45f, 0.4f, 0.38f), 0.0f, 0.55f, a, n);
    public static Material Glass(Texture2D a = null)
    {
        var m = Make("Glass", new Color(0.8f, 0.9f, 0.95f, 0.25f), 0.0f, 0.1f, a);
        m.SetFloat("_Surface", 1f); // transparent
        m.SetFloat("_AlphaClip", 0f);
        m.SetFloat("_Blend", 0f);
        return m;
    }
}
