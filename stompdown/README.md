# Stompdown

A two-player 3D game for one computer and two phones. You are each a giant monster, fighting in a city you can smash to pieces. The computer shows the fight and your phones are the controllers.

## Play online

Open **https://stompdown.vercel.app** on the computer and scan the QR code with both phones. Nothing to install, and the phones can be on any wifi or mobile data. A laptop plugged into a TV is the best way to play.

Click the big screen once so the browser lets it play sound. Press `F` for full screen.

**Only one phone?** Tap **Play the computer**. **No phone?** Press `K` on the big screen: WASD moves, `J` smash, `K` grab, `L` dash, `I` special, `1` to `4` picks your monster, `Enter` starts.

## How to play

| Phone | What it does |
|---|---|
| **Left thumb** | Moves you. Walking into a building crushes it |
| **Smash** | Three hits in a row, and the third sends them flying |
| **Grab** | Near your rival: picks them up, press again to throw. Otherwise: rips up a chunk of city to throw |
| **Dash** | A burst of speed. Nothing can touch you for the first moment |
| **Special** | Your monster's big move, once the bar is full |

- Smashing the city, landing hits and getting hurt all fill your special.
- Throw your rival **through** a building for extra damage, or into the sea.
- Swing at a flying rock at the right moment and it goes straight back, harder.
- Swing at the same time as your rival and you **clash**: mash the phone to win it.
- Been grabbed? Mash to break free.
- Red fuel tanks explode. A blue beam of light is a power core: first one there gets a full special.
- With 28 seconds left, meteors fall. Red circles show where.
- First to win 2 rounds takes the match.

| Monster | Special |
|---|---|
| **Magmaw**, lava lizard | **Meltdown**: a fire beam that melts whole streets. Steer it |
| **Voltusk**, storm mammoth | **Thunderdrop**: a giant leap that lands as a shockwave. Dash through the ring |
| **Thornback**, boulder beast | **Wrecking Ball**: curl up and roll through everything |
| **Brinefang**, deep sea horror | **Tide Bombs**: six exploding water bombs that chase your rival |

If a phone locks or loses signal, the game pauses and that phone gets its place back.

## Change the game

To run it on your own computer you need [Node.js](https://nodejs.org) 18 or newer:

```bash
cd stompdown
npm install     # only the first time
npm start       # then open http://localhost:3000, phones on the same wifi
npm test        # checks the rules, with computer players fighting every pairing
```

There is no build step. Save a file, then refresh the big screen.

| I want to... | Open |
|---|---|
| Change damage, speed, health, round length, colours | `public/js/config.js` |
| Add a move or a new rule | `public/js/sim.js` |
| Change the city's layout | `public/js/city.js` |
| Reshape a monster, or sculpt a new one | `public/js/monsters.js` |
| Change how monsters move | `public/js/anim.js` |
| Change buildings, sky, sea, lighting | `public/js/world.js` |
| Change explosions and the camera | `public/js/fx.js`, `public/js/view.js` |
| Change sounds or music | `public/js/audio.js` |
| Make the computer player smarter | `public/js/bot.js` |
| Change the phone controller | `public/phone.html`, `phone.css`, `js/phone.js` |

**Try this first:** set `HP` to `60` and `METER_HIT` to `5` in `config.js` for specials all the time.

## How it works

The big screen runs the whole game. `relay.js` only passes messages between it and the phones, so there is one version of the truth and nothing to keep in sync. `sim.js` holds the rules and never draws anything, which is why the tests can play whole matches in a second. If the computer is slow, `view.js` lowers the picture quality until the game runs smoothly.

`public/vendor/three.min.js` is [three.js](https://threejs.org) 0.188.0 (MIT license), bundled down to the parts used here.
