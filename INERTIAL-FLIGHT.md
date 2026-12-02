# Independent flight and body attitude

Ships now have two separate states. Navigation uses `yaw` for the requested horizontal course and controls speed through the existing acceleration and jerk limits. Physical velocity lives in `vx`, `vy`, and `vz`. Thrusters bend that vector over time. The world-space `bodyQ` quaternion controls the hull's attitude around its own centre.

`xPose` converts that quaternion into the native renderer's yaw-relative axis-angle format. Native hulls, the Three hull renderer, weapon mounts, firing arcs, sensor cones and collision envelopes therefore read the same attitude. A ship can face across or against its travel direction without rotating its existing momentum. Damage debris, shot interception and traffic prediction use the physical velocity.

## Control and AI

- W/S changes throttle. A/D or left/right arrows applies body yaw. Up/down arrows applies body pitch. Q/E applies body roll. All three axes remain usable through vertical and inverted attitudes.
- Holding Z cuts directional thrust while preserving velocity. The player can rotate, aim and fire while drifting. Releasing Z lets the engines redirect momentum toward the current bow. X brakes.
- Body angular authority scales from 2.8 rad/s on small craft to 0.12 rad/s on very large hulls. These are attitude limits. The route controller retains its separate course commitment and turning-circle rules.
- AI hulls follow fresh sensor contacts with their body while their course continues through the fight. Small craft can perform a full axial roll or pitch flip. A formation retains its flight shape until combat releases its members.
- Artillery hulls hold approximately 72% of their main battery range behind a target and acquire contacts at the corresponding sensor range. Emergency orders, traffic avoidance, cover and line-of-fire rules still apply.
- A catastrophic loss burst also reaches distant surviving flights through casualty reports. Losing at least 10% of the initial fleet, with a minimum of three ships, within three seconds triggers the existing charge-or-flee response. The report itself cannot authorize weapon fire; a direct sighting or normal fire-control report must replace it.

The global pace factor is 1.65. Class multipliers lift capital and escort speeds more than interceptor speeds, while the original class, fleet, engine-allocation and damage modifiers remain. A fixed-seed Empire/Rebel muster with 12 ships per side gives Imperial capital cruise speeds of about 46–57 m/s and a TIE hero cruise speed of about 130 m/s. These are sample equipment rolls, not universal class values.

## Contacts

The spatial broad phase encloses both endpoint orientations and the corner arc between them. The narrow phase uses all 15 oriented-box separating axes. Translation is continuous. Rotation is divided into bounded angular intervals, each with a corner-travel margin, so a thin rotating tip cannot pass through a nearby hull between frames.

A rotational impact clips both hulls to the first contact interval. Mass-weighted impulses remove closing velocity and preserve tangential momentum. Four bounded solver passes resolve stacked overlaps. Existing overlap correction does not itself cause damage; high-speed impacts and deliberate rams retain their damage rules. Destroyer debris shields still use their existing debris-only clearance rules.

The envelopes remain conservative boxes around whole hulls. They do not model every opening or appendage with individual mesh triangles. Rotational padding can leave a small clearance at contact, bounded by the interval's corner travel.

Live interpolation blends body quaternions. Replay stores an equivalent attitude in its existing compact record, identifies body poses with a flag, and interpolates them on the quaternion arc. This preserves a pitch flip through a vertical attitude without a yaw/roll discontinuity.

## Verification

`tests/tribute-new/inertial-flight.test.cjs` drives the real player, AI, mount, collision and replay entry points. It checks complete local-axis rotations under drift, gradual thrust redirection, a capital tracking across its course, a rotating-tip contact whose endpoint boxes are clear, tangential momentum, and replay through a vertical flip.

The traffic, destroyer and helm regressions retain high-speed crossings, coincident and rotated overlaps, separate thin-hull lanes, embedded heroes, head-on avoidance, debris shields, throttle, boost, braking and input release. The old tests that required a capital to stay level and below 16 m/s now check bounded attitude changes and the new class speeds.

`MOTION.md` records the earlier flight model's historical benchmarks. Its absolute speed, pitch and body-spin assumptions do not describe this update.
