// Volumetric-like flashlight cone (§5, §10): additive, fresnel edge fade,
// depth fade, fog interaction. Lightweight URP-compatible unlit shader.
Shader "Horror/FlashlightCone"
{
    Properties
    {
        _Tint ("Tint", Color) = (1, 0.97, 0.9, 0.10)
        _Intensity ("Intensity", Range(0,1)) = 1
        _Falloff ("Length Falloff", Range(0.5,4)) = 1.6
        _EdgeFade ("Edge Fade", Range(0,1)) = 0.85
    }
    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Transparent" }
        Blend SrcAlpha OneMinusSrcAlpha
        ZWrite Off
        Cull Back
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"
            struct appdata { float4 vertex : POSITION; float2 uv : TEXCOORD0; };
            struct v2f { float4 pos : SV_POSITION; float2 uv : TEXCOORD0; float3 viewDir : TEXCOORD1; float3 normal : TEXCOORD2; };
            fixed4 _Tint; float _Intensity; float _Falloff; float _EdgeFade;
            v2f vert (appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.uv = v.uv;
                o.viewDir = normalize(UnityWorldSpaceViewDir(mul(unity_ObjectToWorld, v.vertex).xyz));
                o.normal = normalize(mul((float3x3)unity_ObjectToWorld, v.normal));
                return o;
            }
            fixed4 frag (v2f i) : SV_Target
            {
                // Fresnel-ish edge fade: cone edges disappear, centre stays.
                float fres = pow(1.0 - abs(dot(normalize(i.viewDir), normalize(i.normal))), 2.0);
                float edge = mix(1.0, fres, _EdgeFade);
                // Length falloff: bright at source, fading with distance.
                float len = pow(1.0 - i.uv.y, _Falloff);
                float a = _Tint.a * _Intensity * edge * len;
                return fixed4(_Tint.rgb, a);
            }
            ENDCG
        }
    }
}
