# Orbital Yard

A procedural starship general-arrangement drawing, generated in the browser from a
seed. One self-contained HTML file, no build step, no dependencies.

**[Open it →](https://johnbr0phy.github.io/orbital-yard/)** · by [@JohnBr0](https://x.com/JohnBr0)

## What it does

Every ship is assembled from a slot contract rather than drawn: a hull topology
publishes five sockets — cockpit, wing, tail, booster, gear — and every variant in
the library is cut to the same socket, so any combination mates. Hulls themselves are
chains of sections joined by connectors, and the multi-hull chassis berths two, three
or four independent masses and links them with the same joint library.

The drawing is real orthographic projection with hidden-line removal: each ship is
tessellated once into a depth buffer, and every line is clipped against it, so nothing
shows through and draw order never decides what is visible. Shading is vector
hatching cut in each surface's own parameter space, clipped by the same buffer.

Output is pure vector throughout — the PNG and SVG exports are the same drawing.

## Controls

| | |
|---|---|
| `N` | new ship |
| `R` | reset the pictorial |
| drag | orbit the pictorial |
| rail | lock any slot and roll the rest |

## Running locally

Open `index.html`. That is the whole thing.

## Armada

`armada.html` musters the yard's output by the thousand — and no two ships in
the fleet are the same. Every hull is rolled from its own seed by the same
`buildShip`, forged in a pool of workers off the main thread, and scattered
at random through one flattened cloud, a hash grid keeping neighbours off
each other's hulls. The fleet bakes into merged spatial chunks — static
geometry, frustum-culled, two facet levels — so thousands of unique ships
draw in a few dozen calls, and any ship you fly up to is re-forged at full
facet count on the fly. 500 to 5,000 ships.

Every fleet also musters eight great ships built on the same joint library:
one 50-hull leviathan, two 25-hull dreadnoughts and five 10-hull ark
carriers — a central keel with further hulls berthed in rings around it,
each one its own section chain. The flag group rail names them.

Click any ship and the camera flies to her and holds her: drag orbits
around the hull, the wheel closes in. The card gives her designation,
dimensions, complement, a service record and the crew who hold her — every
word off the ship's own seed, so she tells the same story every time you
ask, and no two ships have led the same life. Click open space to release
her; the camera is free flight the rest of the time.

| | |
|---|---|
| click a ship | hold her: drag orbits, wheel closes in |
| click space | release |
| drag | look (free flight) |
| wheel / `W A S D Q E` | fly (`shift` boosts) |
| `N` | new fleet |
| `P` | palette |

## The Shoal

`armada-alien.html` re-binds the yard's forge to a hatchery: the same seeds,
workers and drawing, but every vessel is grown — eight body plans of ribbed
vertebral spines, membranes, scythes and tendrils, from plankton-small spore
mines to hive queens trailing beards of hook tentacles.

## Total War

**[Open Total War](https://johnbr0phy.github.io/orbital-yard/armada-total-war.html)**

All **23 fleets** fight at once, with **600 ships per fleet** and **13,800 individual
ships** at launch. Each fleet fields fighters, frigates and capitals, including
rear-line artillery. This page uses its own worker simulation and shared GPU hulls.
All ships keep fighting when distant or outside the camera. Graphics quality
changes detailed hulls and effects, never the starting population.

Use **Action** for close fighting or **Overview** for the whole battlefield.
**Fleets** follows a selected faction. Drag to orbit and pinch or scroll to zoom.
**New war** restarts every fleet at 600. Sound starts only from its button.
See [TOTAL-WAR.md](TOTAL-WAR.md) for the model, controls, budgets and measured limits.

## The Tribute War

**[Fight it →](https://johnbr0phy.github.io/orbital-yard/armada-war-tribute.html)**

`armada-war-tribute.html` is every fleet we grew up with in one sky: Imperial,
Rebel, Minbari, Shadows, EarthForce, Starfleet, Klingon, Borg, the First Ones
and more. Pick two, click a ship to chase her, and read what she is thinking
as the war turns.

**[Watch the new broadcast →](https://johnbr0phy.github.io/orbital-yard/armada-war-tribute-new.html)**

`armada-war-tribute-new.html` opens with **Quick battle** and **Curate War**.
Quick battle rolls two fleets. Curate War lets you choose both fleets, their
allies and the size of the battle. The last fleet standing wins. Each new war
draws fresh squadrons, formations, arrival times and tactics. The camera
follows incoming ships and switches to the fighting as contact develops.
**Rematch** rolls another battle between the same opponents. **Replay this start**
and copied battle links preserve the original draw.

[Follow a Drift fighter over Yavin 4](https://johnbr0phy.github.io/orbital-yard/armada-war-tribute-new.html?battle=12,24,3,6,-1,-1).
In **Action** view, watch for a larger ship coming into view above the
fighter around 16 seconds. The camera can jump into the cockpit when a
shot is heading straight for the pilot. A miss takes you back outside too.

[Watch the Rebels face the First Ones](https://johnbr0phy.github.io/orbital-yard/armada-war-tribute-new.html?battle=42,48,6,17,-1,-1).
A heavy loss can split a formation. Some crews jump out while escorts
cover them. Others regroup or turn on their pursuers. Watch the wrecks
for lifeboats and engine sections still under thrust. Reinforcements can
change course around the wreckage, and a ship that loses thrust near a
planet may have only seconds to restart its engines.

[Watch the First Ones over Coruscant](https://johnbr0phy.github.io/orbital-yard/armada-war-tribute-new.html?battle=1101,20,17,5,-1,-1).
At 1× the first iris opens around six seconds. Look for the Servitor's
fracture, the Vorlon's lightning and First Light between 15 and 22 seconds.
A hunter can peel away and draw pursuers across another's path. Watch
for a stolen volley turning home, or a lance branching back through the
fleet from beyond the impact. Targets and follow-up strikes depend on
which ships are still in reach.

[See a Minbari jump from the bow](https://johnbr0phy.github.io/orbital-yard/armada-war-tribute-new.html?battle=25,24,7,9,-1,-1,7).
The ship crosses a fixed opening. Fly around it to see the throat and
streams of light behind the rim. Rifts and conduits have their own profiles.

[Watch the first volley over Yavin 4](https://johnbr0phy.github.io/orbital-yard/armada-war-tribute-new.html?battle=77,50,5,6,-1,-1).
At 1×, watch the surface around 11 seconds. Regions light up in sequence
before the beams reach the fleet. More regions join in on later volleys.

[Watch Eclipse arrive](https://johnbr0phy.github.io/orbital-yard/armada-war-tribute-new.html?battle=124,16,7,9,-1,-1,1).
At 1×, look for the jump around 48 seconds.
In a random war, one in ten draws gives Eclipse a chance to join. The fleets
must still be closely matched after heavy losses, with room for its arrival.

Some wars begin in low orbit. On a world with air, try taking the helm,
cruising toward the horizon and pulling up as the heat rises. Air gets denser
with depth. A fast dive can cost you the hull. A shallow pass lets you climb
back into space and cool down. Wreckage falls under gravity and can break
apart under pressure. The camera stays with the battle.

[Watch the flight deck](https://johnbr0phy.github.io/orbital-yard/armada-war-tribute-new.html?battle=7,48,0,9,-1,-1).
Look for the Poseidon around 17 seconds. Only large carriers and carrier
conversions with enough continuous hull plating can take a working bay.
The shutters vary by fleet and class. Fighters stay level on the launch
rail, then bank, climb or sprint clear. Pilots aboard a carrier count toward
the fleet from the start. A damaged fighter can return for repairs and fly
another sortie if the landing lane stays clear.

[Follow the Millennium Falcon into battle](https://johnbr0phy.github.io/orbital-yard/armada-war-tribute-new.html?battle=42,24,6,5,-1,-1,6&follow=6)
or [turn the freighter in Ship Study](https://johnbr0phy.github.io/orbital-yard/tribute-new-models.html?fleet=6).
The blue drive follows the curve of the engine bank. Incoming fire lights a
moving patch of the deflector field. Heat shimmer and hyperspace shock waves
are disabled with reduced motion.

The HUD keeps Curate War, Pause, Sound and Options close at hand.
Options exposes secondary controls, the kill feed and pilots' thoughts.
Instant replay remains on `R`, and
time runs from pause to 4× (`Space`, `1`–`5`). The result card names an MVP and
offers highlights you can save as a card or WebM clip. Engines, guns, hits and
fly-bys form a spatial mix with Doppler and selective HRTF on headphones, with
equal-power panning in Speakers mode. There is no music, stinger or coda. See
[CURATED-WAR.md](CURATED-WAR.md) for the release changes and controls, and
[AUDIO.md](AUDIO.md) for current audio evidence and clearly labelled historical
captures. The before/after clips in [audio/scenes.html](audio/scenes.html) belong
to that earlier audio campaign. `?` lists the keys, `?perf=1` shows where each
frame goes, and `?quality=low|medium|high|ultra` overrides the automatic tier.
The performance overlay counts near, middle and far hulls, plus how many are
cloaked. Pan from an overview into the fleet to see the level of detail change.
Each of the three levels uses a 3D ship. The simulation runs independently of
which model the camera sees.
See [DECISIONS.md](DECISIONS.md), [PERFORMANCE.md](PERFORMANCE.md) and
[WRITEUP.md](WRITEUP.md).

[Watch the Mondoshawan face the Tyranids](https://johnbr0phy.github.io/orbital-yard/armada-war-tribute-new.html?battle=42,48,13,21,-1,-1,21).
The Bronze Guard's interceptors and escorts form ranks around four types
of ark. The old convoy ships remain in Ship Study. Across the line, ten
Tyranid organisms breathe, flex their claws and open their jaws as they fire.
[Rotate the living Hive Ship](https://johnbr0phy.github.io/orbital-yard/tribute-new-models.html?fleet=21&class=5&motion=1)
or [watch a four-second clip of the Hive Ship and Kraken](https://johnbr0phy.github.io/orbital-yard/assets/tribute/hive-swim.mp4).

Three fleets inspired by Iain M. Banks’s *Consider Phlebas* and *Excession*
bring 21 original ship designs to Tribute New. Watch
[the Culture face the Idiran Empire over Idir](https://johnbr0phy.github.io/orbital-yard/armada-war-tribute-new.html?battle=77,45,23,24,-1,-1,24)
or [the Affront hunt the Culture over Kitefall](https://johnbr0phy.github.io/orbital-yard/armada-war-tribute-new.html?battle=1337,40,25,23,-1,-1,23).
[Ship Study](https://johnbr0phy.github.io/orbital-yard/tribute-new-models.html?fleet=23&class=6)
lets you rotate each hull. Ship sizes, names and the battle sites Kitefall
and Hunting Weather are game inventions or adaptations.

[Watch the Vogon Constructor Fleet meet the Panspecific Galactic Culture](https://johnbr0phy.github.io/orbital-yard/armada-war-tribute-new.html?battle=42,24,26,27,-1,-1,26).
In Ship Study, compare the yellow and graphite machinery of the
[Vogon flagship *Notice of Intent to Demolish*](https://johnbr0phy.github.io/orbital-yard/tribute-new-models.html?fleet=26&class=hero)
with the billowing silk and pearl core of the
[Panspecific flagship *A Thread Between Worlds*](https://johnbr0phy.github.io/orbital-yard/tribute-new-models.html?fleet=27&class=hero&motion=1).
The two fleets draw on Douglas Adams’s *The Hitchhiker’s Guide to the Galaxy*
and Adrian Tchaikovsky’s *Children of Time* series. Each has seven original
ship classes. Choose a class under **Ship** and use **Next hull** to compare
ships of the same class. Use **Preview flowing silk** to see each web draw
in around its keel, then unfold. The player’s design reference guided the
silhouette. [Neil Richards’ web ship interior](https://www.artstation.com/artwork/ELRD9v)
and [Stepan Polivanov’s solar sails](https://www.artstation.com/artwork/3qRrog)
informed the filaments and the way light picks out creases in the surface.

Each of the 28 fleets has a homeworld with its own sun, atmosphere and cities.
Battles take place in low orbit. Planetary artillery can fire into the fight.
The outcome of a war leaves saved galaxy ownership unchanged. For the original
galaxy design, see [UNIVERSE-NEW.md](UNIVERSE-NEW.md).

The First Ones are not a navy. Eight unique giants — the Traveller, the
Lordship, Thoughtforce, the Triumviron, Dark Knife, Lorien's vessel, Kosh's
ship, a Hand servitor — each a different ancient, each kilometres long.

## The War

`armada-war.html` puts both fleets in one sky. They hyperspace in from
opposite sides and fight it out: squadrons dealt stratagems from Sun Tzu,
crown ships with a turret per hull and spinal lances, ion cannons that
charge before they speak, mines, seekers, gatling tracer, dogfights with
misses, and wreckage that carries the dead ship's momentum and litters the
field until the next war. The banner names the fleet that holds the sky.
