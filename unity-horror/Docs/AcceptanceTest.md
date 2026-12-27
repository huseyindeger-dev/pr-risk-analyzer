# Final Acceptance Test (§12) — In-Game Only

Run every check in a **built player** at target hardware settings, never in
the Scene view. An asset that passes only in Scene view is not finished.

## Per-asset sign-off

- [ ] Mesh reads as detailed at 0.5 m inspection distance (bevels, screws,
      panel lines, weld marks visible)
- [ ] Silhouette reads professional and unambiguous at 30 m in fog
- [ ] Materials react correctly to flashlight sweep (metal ≠ concrete ≠
      rubber ≠ biological)
- [ ] Shadows believable (contact + area shadow, no leaking, no peter-panning)
- [ ] Looks correct in darkness (no albedo blowout, no dead-black shapes)
- [ ] Looks correct from distance (LOD1/LOD2 — no popping at transitions,
      shadow LOD off at LOD2)
- [ ] Performance: ≤0.3 ms render cost per hero asset in GPU profiler frame

## Creature behaviour sign-off (§7)

- [ ] Creature enters **Observe** on detection and watches without attacking
      for its personality duration
- [ ] Head tracks player smoothly (no snapping, no skeletal deformation,
      animation blend intact)
- [ ] Eyes lead the head by a visible micro-delay; saccades present; blink
      natural (or anatomy-appropriate observation for eyeless creatures)
- [ ] Creature repositions only when the player is not looking
- [ ] Creature retreats when discovered and resumes watching elsewhere
- [ ] When line of sight breaks, creature obeys memory limits: investigates
      last-known position or abandons — **never** walks straight to the player
- [ ] Sound-hunter archetype shows no visual tracking at all
- [ ] Player can be *uncertain* whether they are watched — clues are rare
      (`PlayerObservationAwareness` cooldown respected)

## Performance frame budget

- [ ] GPU < 16.6 ms at 1080p target device
- [ ] Baked/static lights dominant; ≤2 real-time shadow lights visible
- [ ] Particle budgets respected (`AtmosphereParticles.emissionScale ≤ 1`)
- [ ] No GC spikes > 2 ms in a 60 s play session
- [ ] Memory: textures streaming active; hero 2K / ordinary 1K budgets held

## Systems

- [ ] Flashlight: smooth on/off, battery drain, low-battery flicker, cone
      fades correctly in fog, follows movement naturally
- [ ] Lighting events all have a narrative/gameplay purpose (review the
      FlickerPattern table in LightingGuide.md)
- [ ] Micro-details readable as *designed* (labels, cable runs, damage
      clusters) — inspect 5 rooms and confirm no random clutter feel
