# Captain anatomy research and implementation

The original research notes below informed the stylized crew models. Fleet and species are separate. For example, a Rebel captain can belong to one of four species. The seed determines the name and physical features. The ship class can also influence species and equipment.

| Fleet | Anatomy and reference |
|---|---|
| Yard | Original setting: varied human crews. |
| Shoal | Original setting: cephalopod mantle, lateral eyes and eight independently curved arms; no human shoulders or face. |
| Lattice | Original setting: floating crystalline intelligence; no biological face. |
| Drift | Original setting: varied human salvagers. |
| Choir | Original setting: radial sensory organism; no bilateral head. |
| Imperial | Human officers, restrained grey uniforms. [Wullf Yularen, official Databank](https://www.starwars.com/databank/wullf-yularen). |
| Rebel | Human, Mon Calamari, Sullustan and Twi'lek crews. Mon Calamari cruiser classes select Mon Calamari: domed head, wide protruding eyes and broad muzzle. Sullustans get large ears and facial folds; Twi'leks get paired tapered lekku. [Mon Calamari](https://www.starwars.com/databank/mon-calamari), [Sullustan reference](https://www.starwars.com/news/much-to-learn-you-still-have-7-things-you-might-not-know-about-sullustans), [Twi'lek anatomy](https://www.starwars.com/news/much-to-learn-you-still-have-7-things-you-might-not-know-about-twileks), all official. |
| Minbari | Bald humanoid with a continuous bone crest around the back and temples; smooth and jagged seeded edges. [Minbari physiology](https://babylon5.fandom.com/wiki/Minbari). |
| Shadow | A separate insectoid body with six jointed legs, two hooked forelimbs, triangular carapace and clustered eyes. Labelled “Shadow presence”: this is a view of the controlling species, not a claim that a Shadow replaces the vessel's integrated organic pilot. [Shadow reference](https://babylon5.fandom.com/wiki/Shadow). |
| Earthforce | Human officers in navy uniforms. [Earthforce personnel and recruitment](https://babylon5.fandom.com/wiki/Earthforce). |
| Federation | Human, Vulcan and Andorian captains. Vulcans have tapered ears; Andorians blue skin, pale hair and mobile antennae. [Official Vulcan design history](https://www.startrek.com/en-un/news/creating-star-treks-first-alien-mr-spock), [Andorian/Aenar reference](https://www.startrek.com/news/strange-new-worlds-101-the-aenar). |
| Klingon | Ridged forehead, heavier brow, natural skin tones and seeded hair/beard. [Official forehead-ridge reference](https://www.startrek.com/news/mark-lenard-an-appreciation). |
| Borg | Pallid assimilated Human, Vulcan or Klingon anatomy, asymmetric ocular hardware and implanted conduits. Command node rather than a conventional independent captain. [Official Borg overview](https://www.startrek.com/news/star-trek-101-the-borg). |
| Mondoshawan / Fifth Element | Mondoshawan vessels get compact turtle-like heads in broad ribbed bronze armour. Mangalore raiders get broad, heavy facial structures; civilian ships get humans. [Creature production reference](https://monsterlegacy.net/2013/03/10/mondoshawan-fifth-element/), [original Mondoshawan head prop](https://propstoreauction.com/lot-details/index/catalog/10/lot/1354/), [film overview and Mangalore affiliation](https://en.wikipedia.org/wiki/The_Fifth_Element). |
| Colonial Marines | Human military crew, olive uniforms. [USCM reference](https://avp.fandom.com/wiki/United_States_Colonial_Marine_Corps). |
| Engineer | Bald pale humanoid, black eyes, raised brow and biomechanical collar/ribbing. [Engineer physiology](https://avp.fandom.com/wiki/Engineer). |
| Yautja | Broad skull, recessed eyes, four articulated mandibles with tusks, no protruding human nose or ears, tapered dreadlocks and mottling. [Anatomy reference](https://www.avpcentral.com/yautja-anatomy). |
| First Ones | Vorlon ships show an encounter suit with a central aperture. Other ancient ships show a deliberately interpretive radial presence: their occupants' anatomy is not established by a ship silhouette. [Encounter suits](https://babylon5.fandom.com/wiki/Encounter_suit), [First Ones](https://babylon5.fandom.com/wiki/First_Ones). |
| Romulan | High angular shoulders, tapered ears and a short, straight fringe. |
| Dominion | Tapered cheek ridges and a purple asymmetric tunic. |
| Space Marine | Heavy respirator, broad shoulder plates and chapter colors. |
| Tyranid | Paired scythes, a ridged carapace and several sets of eyes. |
| Tesla | White pressure shell and a continuous dark, curved faceplate. |

## Pilot camera and roster

Open **Crew** on the title screen to compare the 23 fleets. Drag the portrait or use the arrow keys to turn the head. The roster URL retains the fleet, identity number and gear selection. The gallery uses the same profile and rendering code as the game. Rebuild its thumbnails with `node scripts/crew-roster.cjs` while serving the repository on localhost port 3000 with Playwright and Chromium installed.

During a battle, choose **Options → Pilot cam** or select a ship and press **Pilot cam**. The director shows the captain and then the view from the side of the cockpit before resuming the action. The camera leaves the ship under its existing orders.

## Variation and motion

Seven fleets expose faces in both roles. Minbari, Klingon, Borg and Engineer officers show their faces on the bridge and wear sealed gear in smaller craft. Six fleets use entirely separate nonhuman head and body models. The remaining crews wear fleet-specific sealed helmets. The anatomy notes also describe features of the original software portraits that may be concealed by flight gear.

Profiles persist across the ship card, helm and camera cuts. Facial proportions, hair, scars, skin, markings and equipment vary with the ship seed. A visible pilot turns with the craft, blinks if the eyes are exposed, and reacts to impacts. The exterior battle continues through the canopy.

## Rendering and validation

The high-detail renderer uses one additional shared WebGL 2 canvas. It builds and uploads the separate head and torso meshes only when the displayed profile changes. The main battle canvas retains the ship meshes. Comms portraits refresh at up to 10 Hz and interiors at up to 15 Hz. The original Canvas 2D portraits remain available when WebGL 2 is unavailable.

The pilot model tests check finite vertex data, distinct head and torso outlines for all 23 fleets independently of paint, repeatable identities, expression controls and role-specific equipment. The existing species tests also cover the original software meshes and class-based species selections.
