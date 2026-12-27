# SECTOR 7G — Playable Prototype (browser, no build step)

A live proof of the visual-quality spec: **flashlight system (§5)**,
**purpose-driven lighting (§4)**, **environmental micro-detail (§9)**,
**dust/atmosphere (§10)** and the mandatory **creature observation & gaze
system (§7–§8)** — a *Stalker* with a dedicated OBSERVE state that watches
you, repositions only when you are not looking, retreats when discovered,
and obeys its own perception/memory limits.

Runs on vendored Three.js r160 (`vendor/`, no CDN, no npm install needed).

## Play

```bash
python3 -m http.server 8080 --bind 0.0.0.0 --directory .
# open http://localhost:8080
```

Click **ENTER**, then:

| Key | Action |
|---|---|
| `WASD` | move |
| `Shift` | run (loud — the creature hears you) |
| `Ctrl` / `C` | crouch — **silent**, slows you |
| `F` | flashlight (battery drains; low battery flickers) |
| `R` | fresh battery |
| `B` | behaviour debug overlay (FSM state, perception, memory) |
| `Esc` | release mouse |

## What to look for (spec acceptance, §12)

- **It watches.** The red **OBSERVING YOU** badge means the Stalker is in the
  dedicated Observe state: body still, head tracking you, eyes leading the
  head with a micro-delay, saccades + blinks.
- **It moves when unseen.** Watch it reposition to a new observation point
  only while you are not looking. Stare at it (or light it up) long enough
  and it **retreats** — then resumes watching from elsewhere.
- **It never cheats.** Break its line of sight and it investigates your
  *last known position* only; the `B` overlay shows its decaying memory.
  Crouch-walk and it can hear nothing.
- **Lighting has a language.** Dying fluorescents (hub/east), steady cold
  blue (machine room), warm maintenance lamp (storage), an
  electrical-failure fixture and a red emergency strobe in the **west dark
  zone** — bring the torch.
- **Silhouettes.** Follow it into the west corridor: the strobe backlights
  it into a black outline — recognizable by silhouette alone (§6).
- **Micro-detail.** Panels with bolt/weld detail, louvered vents, flanged
  pipes with valve wheels, switch boxes with status LEDs, sagging cable
  runs with clips, stenciled signage, scattered debris with contact-shadow
  AO strips, dust motes drifting through the beam (§1, §9, §10).

## Code map

| File | Spec |
|---|---|
| `js/materials.js` | §3 canvas-authored PBR materials (concrete, panels, rust, skin…) |
| `js/detail.js` | §1/§9 detail-geometry builders (bolts, welds, vents, flanges, signs, debris) |
| `js/world.js` | §4/§9 facility layout, fixtures, props, nav graph |
| `js/lighting.js` | §4 flicker patterns, §10 dust, §5 cone shader |
| `js/flashlight.js` | §5 flashlight: battery, smooth toggle, flicker, shadows, cone |
| `js/creature.js` | §6/§8 anatomy, procedural gait, gaze solver (eyes→neck chain), blink |
| `js/ai.js` | §7 perception (vision/LOS/hearing/memory) + FSM with OBSERVE |
| `js/main.js` | player, HUD, observation-awareness clues, loop |

This is a prototype: the Unity implementations these systems mirror are in
`../unity-horror/`.
