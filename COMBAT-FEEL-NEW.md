# Thrust, weapon contact and combat sound

This pass makes the faster battle feel heavy enough to follow. Ships build
angular and linear velocity, counter-thrust before settling, and keep their
momentum while their hulls turn. Weapons leave the current barrel, travel to
contact, and give that contact a brief, distinct visual and audible attack.

## Reference

Reviewed the transcript of ScreenCrush's **Star Wars: Starfighter Teaser
Trailer Breakdown: Star Wars Easter Eggs you missed!**, published November 30,
2026: https://www.youtube.com/watch?v=pUCpaRe18uY

At 5:45, Ryan Arey discusses the ships breaking the preceding quiet. At
8:13 to 8:36, he describes a chase that feels photographed from within the
scene: the camera responds to a close pass, the lens has physical
imperfections, and a hull-mounted view has a plausible position. The video
player stalled in the review environment, so this is a transcript reference,
not a claim of watching or listening to the full video.

The implementation takes two specific ideas from that discussion: leave room
between loud events, and let nearby motion affect a camera that has inertia.
The camera has no continuous random shake or permanent dirt overlay.

## Flight and camera

- Attitude uses persistent hull-space angular velocity and finite angular
  acceleration. A reversed input first counter-fires against the existing
  rotation. Capital ships have less angular authority than fighters.
- AI rolls respond to a fresh threat. There is no timer that starts a full
  roll during ordinary flight. Manual roll, drift and flips remain available.
- Translation integrates one persistent three-dimensional velocity. Turning
  the hull does not rotate that velocity. Drive spool, acceleration and
  braking depend on hull size, including the transition from transit power.
- Small craft have higher cruise and dash targets. They reach those targets
  through acceleration, rather than an instant velocity replacement.
- Main engine light and sound use acceleration along the hull's forward
  axis. Side and counter-thrust use separate maneuver and braking signals.
- A damped camera mount reacts to close crossings and blasts. Mounted views
  also lag slightly under acceleration. These offsets affect only the view,
  never the hull, collision volumes or weapon aim. Reduced motion, pauses,
  replays, camera cuts and a new battle clear the response.

This is a bounded game flight controller with maneuvering thrusters. It is
not a full orbital simulator. Visible laser bolts retain cinematic travel
speed; genuine sustained beam weapons retain their separate behavior.

## Weapons and explosions

Fighter lasers travel at 1,650 m/s and use a compact luminous segment, about
9 m for a 20 m fighter. Weapon lead accounts for relative velocity, and rounds
inherit the firing ship's velocity. Delayed salvos use the live barrel
transform when each round launches. A projectile advances only for time that
has elapsed since its launch.

Swept hull intersection determines the hit. A short final bolt segment ends
at that same point, outward sparks inherit the target's movement, and a hot
mark follows the struck panel. Visual contact remnants have no firing sound.
Launch sounds are admitted on each fixed simulation step, so a short-range
shot cannot disappear between rendered frames before it is heard.

Damage thresholds can cause localized secondary blasts. Destruction varies
among venting, a spine cascade, staggered magazine bursts and separate reactor
fireballs. Faction signatures and inherited momentum remain. Effect pools
retain their fixed limits: 320 flashes, 2,400 beam/spark entries and the Three
renderer's existing 12,000 ribbons and 4,096 points.

## Audio provenance and production

This pass adds original **ElevenLabs Sound Effects v2** recordings generated
through the connected ElevenLabs app. The new sources cover pulse discharges,
cannons, heavy artillery, main thrusters, maneuvering jets, hull impacts,
explosions and tearing debris. Existing fleet recordings retain each fleet's
texture within the rewritten playback, synthesis, event timing and mix.
See `SOUND-DESIGN-NEW.md` for provenance, role selection and measurements.

Discharges now have compact category-specific attacks and fleet texture.
Engines spool with actual thrust and settle into a quiet coast. Maneuvering
jets remain distinct from the main drive. Explosions stage their initial
attack, body and debris, with space in the mix for nearby events. Bounded
procedural engines, weapons and cockpit sound cover missing or loading
recordings. Music remains disabled.

## Verification boundaries

Regression checks exercise finite angular acceleration, velocity continuity,
class limits, all-fleet approaches, pilot control, projectile contact,
current barrel transforms, collision/debris behavior, effect budgets,
camera timing, audio fallback and the existing mobile menus in both runtimes.
Real Three geometry is tested separately from the no-op WebGL simulation
harness. Offline Web Audio captures exercise the actual recordings and graph.

The test browser does not expose WebGL2. These checks do not establish visual
quality or frame rate on a real mobile GPU. No new runtime dependency or sound
generation API request is required to play the battle.
