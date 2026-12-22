# Gravity Tag

A two-player game for one computer and two phones. The computer shows the arena and your phones are the controllers.

You can't hit your rival. You change **which way gravity pulls them**, and drop them into the spikes.

## Play online

Open **https://gravity-tag-seven.vercel.app** on the computer and scan the QR code with both phones. Nothing to install, and the phones can be on any wifi or mobile data.

## Run it on your own computer

Use this when you're changing the game. It also has the least lag, because nothing leaves your wifi.

You need [Node.js](https://nodejs.org) 18 or newer (get the LTS version).

```bash
cd gravity-tag
npm install     # only the first time
npm start
```

Then open **http://localhost:3000** on the computer.

## Connect the phones

1. Put the computer and both phones on the **same wifi**.
2. Scan the QR code on the screen with each phone's camera. (Or open the address under it and type the 4-letter room code.)
3. Type your name and tap **Join**. You can practise straight away.
4. When both of you tap **Ready**, the match starts.

Click the big screen once so the browser lets it play sound. Press `F` for full screen.

**Only one phone?** Tap **Play the computer**. **No phone?** Press `K` on the big screen to play with the keyboard, then `Enter` to start.

### The phone can't open the page

- **Windows or Mac asked about the firewall?** Choose **Allow**, including on private networks. If you missed it, allow Node.js in your firewall settings.
- **Computer has more than one network?** Press `N` in the lobby to try its next address.
- **School, hotel or guest wifi** often stops devices from talking to each other. Turn on one phone's hotspot and connect the computer and the other phone to that.

## How to play

| Phone | What it does |
|---|---|
| **Left thumb** | Moves you |
| **Swipe on the right** | Throws your rival that way: up, down, left or right |
| **Dash** | A quick burst where you're steering, or away from gravity if you aren't |

- **Bounce it back:** dash right after you get thrown and the throw hits them instead. They can bounce it back too.
- You hold 3 throws and they recharge, so don't waste them.
- Three hearts a round. First to 3 rounds wins.
- The falling streaks and arrows in your colour show which way you're being pulled.
- **Green shield** blocks one hit. **Pink bolt** makes your next throw a mega throw.
- After 25 seconds the spikes start to spread.

If a phone locks or loses wifi, the game pauses and that phone gets its seat back.

## Change the game

Save a file, then refresh the big screen. There is no build step.

| I want to... | Open |
|---|---|
| Make gravity stronger, add hearts, change dash speed or colours | `public/js/config.js` |
| Add or change an arena | `public/js/arenas.js` |
| Add a power-up or a new rule | `public/js/sim.js` |
| Change how things look | `public/js/render.js` |
| Change sounds or music | `public/js/audio.js` |
| Make the computer player smarter | `public/js/bot.js` |
| Change the phone controller | `public/phone.html`, `phone.css`, `js/phone.js` |

**Try this first:** set `GRAVITY` to `600` in `config.js` for moon mode.

**Then add an arena.** Paste this into the `ARENAS` list in `arenas.js`:

```js
{
  name: 'My Arena',
  spikes: [['top', 300, 1180], ['bottom', 600, 880]],
  bumpers: [{ x: 740, y: 400, r: 60 }],
  spawns: [[200, 600], [1280, 600]],
},
```

Run `npm test` after changing rules or arenas. It checks that nobody spawns in spikes, and has bots play every arena to make sure each round ends.

## How it works

```
phone  --(your thumbs)-->  relay.js  -->  big screen (runs the whole game)
phone  <--(buzz, hearts)-  relay.js  <--  big screen
```

`relay.js` only passes messages along. The game runs on the big screen, so there is one version of the truth and nothing to keep in sync. `server.js` runs the relay on your computer and `api/ws.js` runs the same one on Vercel. Merging to `main` updates the online version.
