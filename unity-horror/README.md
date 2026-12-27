# Unity URP — Industrial Horror: Visual Quality & Creature Observation Package

Implements the mandatory specification (§1–§12) as a **drop-in Unity URP package**:
detailed-mesh workflow, LOD, materials, cinematic lighting, realistic flashlight,
per-creature art direction, and **NPC player observation / gaze tracking with a
dedicated OBSERVE state**.

> This repository (`pr-risk-analyzer`) is a Python GitHub Action, not a Unity
> project. This folder is therefore a self-contained Unity package you import
> into your own URP project — it does not modify the Action. A playable
> browser prototype proving the same systems lives in `../prototype/`.

## Import (Unity 2022.3 LTS / 2023.x, URP 14+)

1. Create a URP project (or add URP to an existing one).
2. Copy `unity-horror/` into `Assets/`.
3. Follow `Docs/LightingGuide.md` for renderer / asset settings.
4. Assemble prefabs per `Prefabs/PrefabSetup.md`.
5. Author creature meshes per `Docs/CreatureArtDirection.md` and
   `Docs/AssetPipeline.md` (LOD0/1/2, baked maps, texture budgets).
6. Run the checklist in `Docs/AcceptanceTest.md` **in-game**, not in Scene view.

## Contents

| Path | Spec | What it is |
|---|---|---|
| `Scripts/Core/CreaturePersonality.cs` | §7 | Archetypes (Stalker / Territorial / Ambush / Sound Hunter) + tuning profile |
| `Scripts/Core/CreaturePerception.cs` | §7 | Vision cone, LOS raycast, hearing, memory, last-known position |
| `Scripts/Core/CreatureGazeController.cs` | §7–§8 | Head tracking, independent eye tracking, blink, saccades |
| `Scripts/Core/CreatureAI.cs` | §7 | FSM: Patrol / Observe / Investigate / Hunt / Retreat / Search |
| `Scripts/Core/PlayerObservationAwareness.cs` | §7 | Subtle "it is watching you" clues for the player |
| `Scripts/Player/FlashlightController.cs` | §5 | Battery, beam angle/falloff, flicker, smooth toggle, cone sync |
| `Scripts/Lighting/FlickeringLight.cs` | §4 | Fluorescent / emergency / electrical-failure patterns |
| `Scripts/Lighting/LightingDirector.cs` | §4 | Storytelling lighting events, dark zones, silhouettes |
| `Scripts/Environment/MicroDetailSpawner.cs` | §9 | Seeded debris, cables, signs, wall damage, pipes |
| `Scripts/Environment/AtmosphereParticles.cs` | §10 | Dust, sparks, steam, electrical discharge (budgeted) |
| `Scripts/Performance/LODController.cs` | §2, §11 | Hysteresis LOD (no popping), shadow LOD, culling |
| `Scripts/Performance/MaterialPresets.cs` | §3 | URP Lit presets: painted/rusted metal, concrete, rubber… |
| `Shaders/FlashlightCone.shader` | §5, §10 | Volumetric-like cone: fresnel edge fade, depth fade, fog |
| `Docs/AssetPipeline.md` | §1–§3, §11 | Mesh detail, LOD, texture budgets, bake workflow |
| `Docs/LightingGuide.md` | §4 | URP renderer, probes, fog, bloom, grading |
| `Docs/CreatureArtDirection.md` | §6 | Per-creature anatomy & silhouette direction |
| `Docs/AcceptanceTest.md` | §12 | In-game sign-off checklist |

## Quick start — creature that watches you

1. Create an empty GameObject `Creature`, add `NavMeshAgent` + `CreatureAI`,
   `CreaturePerception`, `CreatureGazeController`.
2. Assign `HeadBone` (neck/head transform), `EyeL`/`EyeR` (eye transforms),
   `Player` (player transform), and a `CreaturePersonality` asset.
3. In `CreatureAI`, set `ObserveDistance` (e.g. 12 m) and enable
   `RepositionWhenUnseen`. The creature will enter **Observe**, track your
   head/eyes, move only when you are not looking, and retreat when discovered.
4. Add `PlayerObservationAwareness` to the player to surface subtle clues
   (distant silhouette, eye-contact beat) without exposing the creature.

See `Prefabs/PrefabSetup.md` for the full hierarchy.
