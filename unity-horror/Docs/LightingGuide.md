# Lighting Guide — Cinematic URP (§4)

Goal: players understand the environment through carefully placed light while
still feeling vulnerable. Never uniformly black; never uniformly lit.

## Renderer / asset settings

- **URP Asset**: enable *HDR*, set `_ HDR Precision` on. Shadows: 2048 main /
  1024 additional, *Soft* filtering, cascade count 2–4 (interiors rarely
  need 4).
- **Baked GI**: Lightmapper GPU Progressive; *Lighting Mode = Mixed
  Shadowmask* on lights that should cast real-time dynamic shadows
  (creatures, player) while receiving baked GI. Static environment =
  *Contribute GI* on.
- **Light probes**: place around walkable space for creatures/player props;
  **APV** (Adaptive Probe Volumes) preferred on 2022.2+.
- **Reflection probes**: one per room/zone, *Refresh = Via scripting* or
  *Every frame (no GI)* only for moving machinery.
- **Contact shadows / AO**: SSAO renderer feature, *Depth Extents* source,
  intensity 0.35–0.5 — subtle, not dirty.
- **Bloom**: threshold ~0.9, intensity 0.25–0.4. Bloom sells emissive tubes
  and emergency strobes, not glow-spam.
- **Color grading**: ACES or Filmic tonemapping; cool teal shadows, warm
  practical highlights, lifted blacks no lower than 0.02 (crush only in
  dark zones), slight vignette.
- **Fog**: exponential squared, density 0.015–0.04, desaturated
  blue-grey `#2A3138`. In dark zones raise density, tint toward black.
- **Volumetric-like beams**: `Horror/FlashlightCone` shader + quads for
  window light shafts (see prototype `prototype/js/lighting.js` for the
  math the shader mirrors).

## Light language (every light has a purpose)

| Pattern | Component setting | Purpose |
|---|---|---|
| Dying fluorescent | `FlickeringLight` FluorescentDying, 4000K | Familiar industrial unease |
| Steady industrial | Fluorescent tube emissive + baked area light | Readable baseline zones |
| Emergency red | EmergencyStrobe, 2000K red `#FF2A18`, shadowmask | Danger / evacuation routes |
| Cold blue | 6500K, steady, no flicker | Machine rooms, sterility, dread |
| Warm maintenance | 3200K work lamps | Human traces, safe pockets |
| Electrical failure | ElectricalFailure bursts | Scripted scares, power-loss beats |
| Dark zones | No lights + denser fog | Vulnerability; flashlight required |

Rules: not every light flickers; flicker only where the fixture is
diegetically broken. Light tells story — red route to safety, warm light =
recent human presence, cold light = machines still running.

## Flashlight (§5)

`FlashlightController` on a child of the camera rig:
soft shadows **only** for the flashlight (one real-time shadow light is the
budget), angle 28–36°, range 25–30 m, warm-white `#FFF2DC`. Battery drain +
low-battery flicker below 18%. The volumetric cone mesh syncs with intensity.
Creature detection uses `IsLitByFlashlight` so light is a *gameplay verb*.

## Distant silhouettes (§4, §7)

Backlight a corridor with one cold-blue light behind a creature spawn point;
the creature reads as a black cut-out. `PlayerObservationAwareness` fires the
"silhouette watching" clue only when the player crosses into the cone's penumbra.
