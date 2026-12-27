# Prefab Setup — Creature + Player

## Creature prefab hierarchy

```
Creature (NavMeshAgent, CreatureAI, CreaturePerception, CreatureGazeController)
├─ Root (Animated)
│  ├─ Hips
│  │  └─ Spine            ← optional spineBone (subtle counter-rotation)
│  │     ├─ Neck_1
│  │     │  └─ Neck_2
│  │     │     └─ Head    ← headBone
│  │     │        ├─ EyeL ← eyeL (+ eyelidL child for blinking)
│  │     │        └─ EyeR ← eyeR (+ eyelidR child)
│  │     ├─ ArmL ... ArmR (clavicle → upper → fore → hand)
│  │     └─ LegL ... LegR (digitigrade: thigh → shin → mid → foot)
│  ├─ LODGroup (LOD0 60k / LOD1 24k / LOD2 6k, shadow LOD off @ LOD2)
│  └─ Observers (detection helper colliders)
└─ Personality (CreaturePersonality asset reference)
```

### Wire-up

| Field | Assign to |
|---|---|
| `CreatureAI.perception` | self `CreaturePerception` |
| `CreatureAI.gaze` | self `CreatureGazeController` |
| `CreatureAI.personality` | a `CreaturePersonality` asset (Create ▸ Horror ▸ Creature Personality) |
| `CreatureAI.playerFlashlight` | the player's `FlashlightController` |
| `CreatureAI.patrolPoints` | empty child transforms on the map |
| `CreatureAI.observationPoints` | hidden corners with LOS to corridors |
| `CreatureAI.coverPoints` | doorway / pillar positions |
| `CreatureGazeController.headBone` | `Head` |
| `CreatureGazeController.eyeL / eyeR` | `EyeL` / `EyeR` |

### Observation points rule (§7)

Observation points must be: outside the player's usual sightlines, with a
clear view of a corridor/junction, and reachable without crossing the
player's view. The AI chooses them only during `!playerLooking` windows, so
the creature appears to *know* the shadows.

## Player prefab

```
Player (CharacterController, PlayerObservationAwareness)
├─ CameraHolder
│  └─ Camera (post: ACES, bloom, SSAO, vignette, fog)
│     └─ Flashlight (SpotLight + FlashlightController)  ← the only real-time
│                                                        shadow-casting light
└─ Model
```

## Room template (§4, §9)

Every authored room needs: one baked baseline light, one purposeful flicker
or practical light, one reflection probe, APV coverage, 3–8 micro-detail
clusters (cables, labels, debris), one storytelling prop, and at least one
shadow pocket deep enough to hide a creature.
