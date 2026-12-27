# Asset Pipeline — Meshes, LOD, Textures (§1–§3, §11)

## 1. Detailed meshes

Every hero asset gets professional modeling: bevels, worn/rounded edges,
screws & bolts, weld marks, panel separation, vents/grills, handles, hinges,
cable connections, damaged sections. Rules:

- Geometry for silhouette/structural detail; textures/shaders for fine
  surface detail (scratches, dirt, fingerprints). Never geometry for scratches.
- Clean topology, correct normals, no shading artifacts, no accidental
  intersections, consistent texel density, designed silhouettes.
- Workflow: high-res source → optimized game mesh → baked normal/AO/mask
  maps → material variants → LODs → profile in-game.

## 2. LOD

| Level | Use | Notes |
|---|---|---|
| LOD0 | Close inspection | Full detail, all maps, shadows on |
| LOD1 | Medium distance | ~40% tris, simplified small parts, shadows on |
| LOD2 | Distant | Low-cost, no shadows, merged panels |
| Shadow LOD | LOD2+ | `shadowCastingMode = Off` (see `LODController`) |

Use hysteresis bands so LOD changes never pop. Prioritize characters,
creatures, inspectable equipment. Enable occlusion culling + static batching.

## 3. Textures & materials

| Asset class | Budget |
|---|---|
| Hero (creature, flashlight, key props) | 2K albedo/normal/roughness/mask |
| Ordinary props | 1K |
| Large surfaces / camera-close heroes | 4K selectively |

Every hero material: albedo + normal + roughness + metallic + AO + mask
where beneficial. Use `MaterialPresets` for consistent responses:
painted metal ≠ rusted metal ≠ bare steel ≠ concrete ≠ plastic ≠ glass ≠
rubber ≠ wood ≠ fabric ≠ biological ≠ dirty. Edge wear, rust, paint
deterioration, moisture and stains live in masks, not in extra geometry.

## 11. Performance without visual compromise

GPU instancing for repeated props, texture atlases for small parts, static
batching for environment, occlusion culling, baked static lighting, selective
real-time lights. Profile memory + render cost; improve the asset instead of
destroying its visual quality.
