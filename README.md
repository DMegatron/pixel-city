# Pixel City

A small open-world sandbox in the browser, drawn in chunky low-poly pixels. The city is 3.2 × 3.2 km
(10.24 km²) and fully drivable, with 1.6 km of mountains to the north, an airport and a military base, and planes you can fly. No dependencies, just Node.js 18+ (the server only hands out the files).

```
cd ~/Desktop/pixel-city && npm start
```
Then open http://localhost:3100. Use `PORT=4000 npm start` for another port. See **Multiplayer** below to play with friends.

## Multiplayer

Everyone plays in the same city and sees each other walking, driving, flying and parachuting, with name tags and
cyan dots on the map. Traffic, pedestrians and police are still local to each player. PvP is on: punch, shoot, run over
and blow each other up (missiles lock onto other players' cars and planes). Kills show in a kill feed, the time of day
is shared, and you can chat. Type your name on the start screen before pressing Play.

**Same Wi-Fi / LAN:** run `npm start`. The terminal prints addresses like `http://192.168.0.110:3100`; friends on the
same network open that in their browser. (You can open `http://localhost:3100` yourself.)

**Online with Cloudflare Tunnel:** install `cloudflared` once (`brew install cloudflared` on macOS), then run

```
npm run online
```

It starts the game server and a free Cloudflare quick tunnel, and prints a `https://something.trycloudflare.com` link
to send to friends (no port forwarding needed). Ctrl+C stops both. Notes:

- Quick tunnels get a new random link every time and have no uptime guarantee. For a fixed address, create a named
  tunnel in your Cloudflare dashboard and run `CLOUDFLARE_TUNNEL_TOKEN=<token> npm run online`.
- Cloudflare Tunnel needs outbound port 7844 (UDP or TCP). Some office/VPN networks block it; the script prints a
  warning and the link shows "error 530". Use another network (home Wi-Fi, a phone hotspot) in that case.
  `TUNNEL_PROTOCOL=http2` forces TCP if only UDP is blocked; `TUNNEL_VERBOSE=1` shows cloudflared's log.
- Up to 16 players. There is no login, so anyone with the link can join while it is running.

| Key | Multiplayer |
| --- | --- |
| Y | Chat (Enter sends, Esc cancels) |

## The city

| District | What's there |
| --- | --- |
| Downtown | Glass towers up to ~135 m, lit windows at night |
| Midtown | Shops and offices, the hospital and the police station |
| Maple Hills | Suburbs with houses, lawns and driveways |
| Ironworks | Warehouses and chimneys |
| The Docks | Warehouses, container stacks and cranes on the quay |
| Greenway Park | Trees, a pond and two stunt ramps |
| Pixel City Airport | Terminal, two runways, hangars, control tower, flyable planes, and the street-race start |
| Sunset Beach | Sand, palms, umbrellas, the bay |
| Ring highway | Wide road around the whole city, with 8 bridges over the river |
| Pine Ridge | Mountains north of the ring highway: forests, rock and snowy peaks up to ~390 m, with valley roads and a lookout at the top |
| Fort Granite | Fenced military base in a valley north of the airport, with its own runway, fighter jets and a parked tank. **Restricted:** going in gives you 4 stars and soldiers |

About 119 km of streets, ~2,750 buildings, traffic that follows the roads, and pedestrians on the sidewalks.
The sun goes round once every 30 minutes. **Resolution** (start screen): Classic is the original chunky look, Sharp (default) and Ultra render the 3D world at a higher resolution; the HUD stays the same size. **Player model** (start screen): Classic is the blocky look, Detailed gives your character a smooth rounded body, and Realistic is a high-poly human with a sculpted face, eyes, hair, five-finger hands and a fitted polo, jeans and sneakers. It only changes your own character; Realistic works best with the Ultra resolution. **Gender** (start screen) switches your character between a male and a female model at every Player model level. At night, cars and bikes light up the road with their headlights.

## Controls

| Key | On foot | In a vehicle |
| --- | --- | --- |
| W A S D / arrows | Walk | Drive and steer |
| Shift | Sprint | |
| Space | Jump | Handbrake |
| F (or Enter) | Get in, or pull the driver out and take the car | Get out (when slow) |
| E / left click | Attack: punch, swing, stab or shoot (hold for automatic guns). Melee moves are listed under **Hand-to-hand** below | |
| Right mouse (hold) or V (toggle) | Aim over the shoulder with a crosshair (looks through the scope with the sniper rifle) | |
| Right mouse or B (hold), with fists, bat or knife | Guard: blocks most of a melee hit and staggers the attacker so you can counter | |
| 1 to 9 / Q / mouse wheel | Switch weapon | |
| R | Reload | Put the car back on the road |
| H | | Horn |
| L | | Headlights: AUTO (on at night) / ON / OFF |
| Mouse | Look around (click the game once to capture the mouse; Esc releases it and pauses) | Look around |
| ` (backtick) | Open the cheat console | Open the cheat console |
| M | Map; click it to set a waypoint with GPS route | |
| C | Camera distance | |
| N | Mute | |
| P / Esc | Pause | |

Phones and tablets get on-screen buttons.

## Things to do

- **Courier jobs ($ on the map):** drive into a yellow marker, then deliver the parcel to the destination before the timer runs out.
- **Street race (R, at the airfield):** hit every checkpoint in time. $1,500 the first win.
- **40 hidden packages:** glowing green boxes scattered around the city, $250 each.
- **8 stunt ramps:** in the park, on the grass north of the airport runways, on the beach, at the docks and in Ironworks. A clean jump pays $500 the first time.
- **Paint shops (P):** drive in and stop. A paint job and repair costs $100, or $200 and it clears your wanted stars.

## Turn-by-turn directions

When you are in a car or on a bike and a route is set (a map waypoint, a courier job or a race), a panel at the top of
the screen shows the next turn: an arrow, TURN LEFT / TURN RIGHT / U-TURN / STRAIGHT ON and the distance to it.
It flashes when the turn is close, says TURN AROUND if you are driving away from the route and ARRIVING at the end.
In a plane (and in races) it shows an arrow pointing straight at the destination instead.

## Flying

Walk up to a plane and press F. There are light planes and an airliner at the airport, and three fighter jets at Fort Granite.

| Key | In a plane |
| --- | --- |
| W / S | Throttle up / down. On the ground, S at idle throttle brakes, and keep holding it to reverse (W stops) |
| A D (or ← →) | Bank and turn (steer while taxiing) |
| Space or ↑ | Pull up. Hold it once you are fast enough to take off |
| Shift or ↓ | Push the nose down |
| E / left click | Jet only: guns (hold to fire) |
| R / right click | Jet only: homing missile, locks onto the vehicle in the box. Land at Fort Granite to rearm (8 missiles) |
| F | Get out when stopped, or bail out with a parachute in the air |

**Parachute:** after bailing out you float down under a canopy (steer with W A S D). Press F to cut it away and free-fall, and F again (higher than ~15 m) to open a new one. Hitting the ground hard hurts: a fall from about 30 m or more without a parachute is fatal, but landing in water is safe.
| C | Camera distance |

The HUD shows altitude, throttle, and a STALL warning when you are too slow. Planes hold their pitch, so level off after climbing.
Land gently: wings level, nose not pointing down, not descending fast. Anything harder, or hitting a building, a tree or a hill, is a crash.
If you fly off the edge of the map, the plane turns back by itself. A plane you leave behind goes back to its parking spot once you are far away.

## Tanks

Take the tank parked inside Fort Granite, or walk up to an army tank and press F to throw the soldier out
(that gives you 5 stars). Drive it like a car: it's slow but shoves cars aside. The turret turns to follow the mouse/camera;
left click fires a shell (2.2 s reload). A red marker shows where the shell will land; look up or down to raise or lower
the gun. Bullets do a tenth of their normal damage to tanks.

## Hand-to-hand

Tap attack in a rhythm to chain a combo; stop and it starts again. The last hit of each combo knocks people down,
the others make them stagger.

| Weapon | Combo | Shift + attack (sprinting) | S + attack | In the air | On someone who is down |
| --- | --- | --- | --- | --- | --- |
| Fists | Jab, cross, hook, uppercut | Flying kick | Spin kick (hits everyone around you) | Jump kick | Kick and stomp |
| Bat | Right swing, left swing, overhead smash | Charging swing | Spin swing | Overhead smash | Ground smash |
| Knife | Slash, slash, stab | Lunge stab | Spin slash | Stab | Ground stab |

Attack while guarding to shove. Some people guard against your hits too; finishers (the last combo hit, rush, spin and
jump moves) break through.

**People fight back.** Some pedestrians are brawlers, some carry a bat or a knife, and a few carry a pistol (more of them
in the Docks and Ironworks). Hit one, or hit someone standing near them, and they may come at you with their own combos, kick
you when you're down, or keep their distance and shoot. Hurt them badly and they may run. Everyone else runs away.

**Reaction time.** People and police take time to turn, aim and react, and that time passes in game time. In hero
slow motion they move, turn and track you just as slowly. A target on the move gets missed, a swing lands before they can
block, and an arrest takes just as long in game time, so mashing breaks free easily.

**Bullets fly.** Every gun shot (yours, the jet cannon's, police, armed people and other players) is a real bullet that travels
at its weapon's speed (pistol 240 m/s up to sniper 520 m/s). Walls, cars and bodies stop bullets, so cover works for you
too. Lock-on aim leads moving targets. In slow motion you can watch bullets cross the street and step out of the way.
With time stopped they hang in the air and carry on when time restarts.

**Dismemberment.** Where you hit matters, and so does what you hit with. Once a limb has taken enough damage it comes off:
- **Knife** (and fast cars): a clean cut. The whole arm or leg flies off in one piece, or just the forearm or shin if the blade
  caught it low. A knife to the neck takes the head off whole.
- **Guns and explosions:** the limb is blown off with a ragged stump. Shotguns, sniper rifles and explosions always shred it into chunks of meat and bone (other guns do half the time). A shot low on the
  arm or leg takes off only the forearm or shin.
- **Heads:** a killing headshot from any gun makes the head explode, and so does a bat to the skull or a stomp on a
  downed person's head. A knife cuts it off instead.
- **Holes in the body:** body shots leave wounds. Rifle and sniper rounds go straight through and blow a bigger exit hole
  out the back. A close shotgun blast tears a big hole and throws chunks. A knife stab leaves a stab wound. Wounds bleed.
- **Bats** break and tear limbs off after a few hits and crush skulls. Fists only knock people around.
- **Hero mode:** punches pop heads, punch straight through bodies or tear arms off; a hero knife can cut someone in half.
- **Explosions:** close up they tear people apart; a little further away they blow off limbs and riddle the body with shrapnel.

People without legs crawl away, people without a gun hand can't shoot, and everyone bleeds from stumps and wounds. Only
non-player characters lose limbs.

## Swimming

Walk into the river, the park pond or the bay and you swim (Shift to swim faster). You don't drown.
Swim to the edge and you climb out. You can't fight while swimming.

## Weapons

| Slot | Weapon | Notes |
| --- | --- | --- |
| 1 | Fists | Punch, or kick someone who is down |
| 2 | Bat | Heavy swing |
| 3 | Knife | Quick stab |
| 4 | Pistol | 12-round magazine |
| 5 | SMG | Automatic, hold to fire |
| 6 | Shotgun | 8 pellets, short range |
| 7 | Rifle | Automatic, long range |
| 8 | Rocket launcher | Blows up cars |
| 9 | Sniper rifle | 5 rounds, one-shot kills out to ~420 m. Aim to look through the 5x scope; useless from the hip. Pickups at the Pine Ridge lookout, by the airport control tower, and inside Fort Granite |

Weapons are glowing pickups around the city (a pistol is right next to where you start) and come back
after a minute. While you hold a gun a crosshair shows where the next shot will land. Without aiming, shots lock onto the
nearest person in front of you (red brackets, red crosshair). Hold the right mouse button to aim exactly. Gunfire scares people, and shooting where the police can see brings stars.
From 2 stars, officers shoot back (see **Wanted level**). Getting busted or wasted costs you your weapons.

## Cheat codes

Type a code while playing, or press ` and type it into the box.

| Code | Effect |
| --- | --- |
| `ARSENAL` | Every weapon with full ammo |
| `LOADUP` | Max ammo for the weapons you have |
| `BOTTOMLESS` | Infinite ammo, no reloading (toggle) |
| `IRONSKIN` | Unlimited health (toggle) |
| `SLIPPERY` | The police can't bust you (toggle) |
| `LOSTCOPS` | Clear your wanted level |
| `BIGBUCKS` | +$100,000 |
| `ZOOMZOOM` | Spawn a sports car in front of you |
| `TWOWHEELS` | Spawn a motorbike |
| `TAXITIME` | Spawn a taxi |
| `HAULER` | Spawn a van |
| `LAWMAN` | Spawn a police car (it's yours, so no stars for taking it) |
| `OUTLAW` | Turn the wanted system off completely: no stars, police and soldiers ignore you (toggle) |
| `FLYBOY` | Spawn a light plane next to you (find a long straight road or field to take off) |
| `JUMBOJET` | Spawn an airliner (needs a lot of open space around you) |
| `JETFUEL` | Spawn an armed fighter jet with 8 missiles (no stars for taking it) |
| `GODMODE` | Every weapon, infinite ammo, unlimited health and can't be busted, all at once, plus a car that can't be destroyed, and you keep your weapons on respawn (toggle) |

## Wanted level

Hitting, kicking or shooting people, gunfire the police can see, explosions, stealing a car in front of the
police, ramming police cars or stealing one earns stars (up to 5). More stars, more patrol cars. Officers get out and chase you on foot.
Stay out of their sight long enough (the stars blink) and they give up.

- **1 star:** officers don't shoot. They run up shouting and arrest you: a bar fills while they cuff you. Mash attack to break
  free (that knocks the officer down and gives you 2 stars). If you're stopped in a car they walk to the door and drag you out.
- **2 stars and up:** officers shoot. They stop their cars further away, spread out, take cover behind parked cars and building
  corners, crouch, then lean out to fire, and move to new cover as you move. They still arrest you if you let one get close.
  Soldiers at Fort Granite fight the same way.
- **5 stars:** the army sends tanks (up to three). They drive after you, stop 30–60 m away, swing the turret round and fire
  shells that explode. Bullets barely scratch their armour; rockets and explosions work.
- **Busted:** an officer finishes arresting you, or you're boxed in by police cars while stopped. You lose $500 bail and start at the police station.
- **Wasted:** health runs out, your car explodes, or your car sinks in the river or the bay (on foot you just swim). You lose a $300 hospital bill and start at the hospital.

Money, packages, stunts, jobs and race times save automatically in the browser. "Reset save" on the pause screen starts over.

## Credits

- Way Big (To'kustar) 3D model: "Waybig Ben 10" by [shreyhaldkar0](https://sketchfab.com/shreyhaldkar0) on Sketchfab, licensed [CC-BY-4.0](http://creativecommons.org/licenses/by/4.0/). Ben 10 characters are © Cartoon Network; the model is used here for a private, non-commercial build.
