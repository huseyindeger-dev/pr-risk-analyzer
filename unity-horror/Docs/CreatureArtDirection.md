# Creature Art Direction (§6) — Anatomy & Silhouette First

Each major creature is individually art-directed: distinct anatomy,
proportions, joints, unique head/mouth/eyes, skin detail. **Recognizable in
silhouette alone** — a black shape in fog must be identifiable before any
material detail is visible.

## Silhouette rules

- One **dominant silhouette cue** per creature (crew of unique shapes):
  - *The Stalker* — elongated neck, forward-canted skull, digitigrade legs,
    impossibly long arms hanging past the knees. Watching is its whole body:
    the neck IS the telescope.
  - *The Warden (territorial)* — broad, hunched, interlocked back plates,
    lantern lure. It plants itself; the head barely moves, so its gaze is
    read through the eye glow alone.
  - *The Ambusher* — compact, low-slung, folded like a spring; smooth
    featureless head with a single vertical slit eye that dilates.
  - *The Listener (sound hunter)* — no eyes at all. Disk-shaped ears
    (4 asymmetric dishes) that visibly cup and rotate toward the noise
    source. Observation is anatomical, not visual — `enableEyeTracking=false`,
    gaze head-rotation driven by `CreaturePerception` hearing.

## Head / gaze anatomy (§7–§8 rig requirements)

- Neck: ≥2 bones (neck + skull) so procedural gaze doesn't shear the model;
  3 (C-spine, neck, head) preferred for Stalker.
- Eyes: separate eyeball transforms (`EyeL`, `EyeR`) with pupil-capable
  material (dilation via shader `_Pupil` float) — `CreatureGazeController`
  drives rotation; blinking via eyelid transforms or scale-blink.
- Jaw: 2-bone jaw for mouth opens; teeth as geometry only where the mouth
  opens on camera, else normal-mapped.
- Never rely on eye *emissive glow* to communicate gaze — glow may be the
  finish, the tracked movement is the base.

## Modeling / materials

- Hero budget: 35–60k tris LOD0, 2K maps (4K allowed for The Stalker head).
- Skin: biological preset (`MaterialPresets.Biological`) + detail normal +
  wetness mask in crevices; subsurface approximation via translucent
  thickness map on membranes/ears.
- Surface irregularities: asymmetrical scars, torn hide, embedded debris —
  sculpted into high-res source, baked to normal. Rust/blood grime masked,
  never uniform.
- LOD1 at 40% tris (drop small spikes/dents below 2 cm), LOD2 silhouette
  shape only, shadows off.

## Movement & animation (§8)

- Dedicated clips: idle-watch (micro-sway, weight shifts), head-turn
  slow/fast, look-away, retreat-behind-cover, notice-reaction (freeze then
  tilt), observe-to-hunt transition (wind-up).
- Procedural gaze layers on top via LateUpdate; always clamped
  (`maxHeadAngle`) so it can never break authored animation or deform skin.
- Eyes lead 0.2–0.4s before the head (`eyeLeadAmount`) — this micro-delay is
  what makes the gaze feel alive.
