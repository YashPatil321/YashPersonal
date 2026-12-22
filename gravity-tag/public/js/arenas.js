/* The arenas. Add your own by copying one of these and changing it.

   The arena is 1480 wide and 740 tall. x goes right, y goes DOWN. (0,0) is the top left corner.
     spikes:  [wall, from, to]           wall is 'top' 'bottom' 'left' or 'right'
     blocks:  { x, y, w, h, spikes }     spikes is a list of sides, like ['top', 'left']
     saws:    { x, y, r, rx, ry, speed } circles around x,y. rx = 0 or ry = 0 makes it slide in a line
     bumpers: { x, y, r }                pinball bumpers
     spawns:  where the two players start (they fall down from here) */
export const W = 1480;
export const H = 740;

export const ARENAS = [
  {
    name: 'The Box',
    spikes: [['top', 480, 1000], ['bottom', 600, 880], ['left', 230, 450], ['right', 230, 450]],
    spawns: [[260, 560], [1220, 560]],
  },
  {
    name: 'Pinball',
    spikes: [['top', 200, 500], ['top', 980, 1280], ['bottom', 560, 920], ['left', 300, 540], ['right', 300, 540]],
    bumpers: [{ x: 740, y: 370, r: 78 }, { x: 400, y: 250, r: 46 }, { x: 1080, y: 250, r: 46 }],
    spawns: [[240, 600], [1240, 600]],
  },
  {
    name: 'The Table',
    spikes: [['top', 0, 260], ['top', 1220, 1480], ['bottom', 500, 980], ['left', 140, 380], ['right', 140, 380]],
    blocks: [{ x: 500, y: 330, w: 480, h: 56, spikes: ['bottom'] }],
    spawns: [[180, 600], [1300, 600]],
  },
  {
    name: 'Buzzkill',
    spikes: [['top', 580, 900], ['bottom', 640, 840], ['left', 270, 470], ['right', 270, 470]],
    saws: [
      { x: 740, y: 370, r: 58, rx: 430, ry: 190, speed: 1.0 },
      { x: 740, y: 370, r: 58, rx: -430, ry: -190, speed: 1.0 },
    ],
    spawns: [[150, 640], [1330, 640]],
  },
  {
    name: 'Jaws',
    spikes: [['left', 60, 260], ['left', 480, 640], ['right', 60, 260], ['right', 480, 640], ['top', 620, 860], ['bottom', 620, 860]],
    blocks: [
      { x: 420, y: 150, w: 60, h: 440, spikes: ['right'] },
      { x: 1000, y: 150, w: 60, h: 440, spikes: ['left'] },
    ],
    spawns: [[250, 640], [1230, 640]],
  },
  {
    name: 'Elevators',
    spikes: [['top', 60, 460], ['bottom', 1020, 1420], ['left', 160, 380], ['right', 360, 580]],
    saws: [
      { x: 560, y: 370, r: 50, rx: 0, ry: 270, speed: 1.5 },
      { x: 920, y: 370, r: 50, rx: 0, ry: -270, speed: 1.5 },
    ],
    bumpers: [{ x: 740, y: 370, r: 54 }],
    spawns: [[260, 600], [800, 640]],
  },
];

/* Where players mess around while waiting for everyone to join. */
export const LOBBY_ARENA = ARENAS[0];
