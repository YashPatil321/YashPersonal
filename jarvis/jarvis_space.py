"""
Orion Space: a glass workspace on your Jarvis monitor (or the projected mat), with objects you grab with your hands.

Everything Orion does can land here as a glass object: answers, lists, plans, images, links, your next event, music,
timers. Your hands are tracked completely (all 21 points of each, drawn live as glass hands) and you work with the
objects directly:

  three finger squeeze (thumb, index, middle together)   grab the object under your hand, move it, let go to throw it
  squeeze one object with both hands                     pull apart / push together to resize, twist to rotate
  pinch (thumb + index)                                  press a button on an object
  flick an object hard off the edge                      dismiss it
  both open hands, pull them together                    gather everything into a stack in front of you
  both open hands, push them apart                       spread everything out in a grid
Mouse and touch work too (drag, scroll to resize, double click to close).

By voice or chat: "desk mode" / "open the space", "pull everything together", "spread it out", "clear the space",
"show me <anything> on the space" (Orion builds the objects). Claude can put objects here with jarvis_ctl.py space.

Settings (local_settings.py):
  JARVIS_DISPLAY = None    which screen is the Jarvis monitor (0, 1, 2...). None = the projector if there is one,
                           else the smallest screen that isn't your main one, else the main one
  SPACE_HANDS = "auto"     "webcam": hands in the air in front of the monitor camera. "desk": hands on the mat under
                           the desk camera (needs the desk calibrated). "auto": the mat when Space is on the projector
                           and the desk is calibrated, else the webcam
  SPACE_REGION = (0.15, 0.12, 0.85, 0.82)   the part of the webcam picture that maps to the whole screen
"""

import json
import os
import re
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))

JARVIS_DISPLAY = None
JARVIS_DISPLAY_NAME = ""     # part of the Orion monitor's name as Windows shows it (e.g. "samsung"). Beats the number
SPACE_HANDS = "auto"
SPACE_REGION = (0.15, 0.12, 0.85, 0.82)
HOME = os.path.expanduser("~")
SPACE_FILE_ROOTS = [os.path.join(HOME, d) for d in ("Downloads", "Documents", "Desktop", "Pictures", "Videos", "OneDrive")] + \
    [os.path.join(HERE, "notes"), os.path.join(HERE, ".cache")]   # files Space may show (the vault is added at start)
FILE_KINDS = {".png": "image", ".jpg": "image", ".jpeg": "image", ".gif": "image", ".webp": "image", ".svg": "image",
              ".glb": "model", ".gltf": "model", ".stl": "model", ".pdf": "pdf", ".csv": "table", ".md": "doc", ".txt": "doc",
              ".mp4": "video", ".webm": "video", ".mov": "video", ".py": "code", ".js": "code", ".ts": "code", ".json": "code"}
TYPES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp",
         ".svg": "image/svg+xml", ".glb": "model/gltf-binary", ".gltf": "model/gltf+json", ".stl": "model/stl", ".pdf": "application/pdf",
         ".csv": "text/csv; charset=utf-8", ".md": "text/plain; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".mp4": "video/mp4",
         ".webm": "video/webm", ".mov": "video/quicktime", ".py": "text/plain; charset=utf-8", ".js": "text/plain; charset=utf-8",
         ".ts": "text/plain; charset=utf-8", ".json": "text/plain; charset=utf-8"}


def allowed_file(path):
    """Only files under the folders Space may show, with a type it knows. No way out with .. or links."""
    try:
        real = os.path.realpath(path)
    except Exception:
        return None
    ext = os.path.splitext(real)[1].lower()
    if ext not in TYPES or not os.path.isfile(real):
        return None
    for root in SPACE_FILE_ROOTS:
        r = os.path.realpath(root)
        if real == r or real.startswith(r + os.sep):
            return real
    return None


def _log(msg):
    print(time.strftime("[%H:%M:%S] ") + "space: " + str(msg), flush=True)


CURRENT = None   # the Space, for routing voice commands about its objects
WIDGETS = {"core": ("core", "orion", "atlas", "clock"), "next": ("next", "next up", "up next"), "music": ("music", "player", "song"),
           "timer": ("timer", "focus"), "agenda": ("agenda", "calendar", "schedule", "day"),
           "system": ("system", "computer", "pc", "stats"), "notes": ("notes", "inbox", "note")}
SPOTS = {"top left": (.17, .2), "top right": (.83, .2), "bottom left": (.17, .8), "bottom right": (.83, .8), "top": (.5, .16),
         "bottom": (.5, .84), "left": (.15, .5), "right": (.85, .5), "center": (.5, .5), "middle": (.5, .5)}


class Space:
    def __init__(self):
        global CURRENT
        CURRENT = self
        self.objects = []          # [{"id", "kind", ...data}]
        self.events = []           # [(seq, event)] recent, for the stream
        self.seq = 0
        # hands per camera, never mixed: HQ only ever sees the webcam's, the desk view only the desk camera's
        self.hands = {"webcam": [], "desk": []}       # [{"pts": [[x, y] * 21], "side": ""}] in screen 0..1
        self.hands_t = {"webcam": 0.0, "desk": 0.0}
        self.hands_seq = {"webcam": 0, "desk": 0}
        self.captured = {"webcam": 0.0, "desk": 0.0}
        self.seen = {"hq": 0.0, "desk": 0.0}          # when each page last had a live stream
        self.source = "webcam"
        self.cond = threading.Condition()
        self.reply_id = None
        self.boards = {"hq": None, "desk": None}       # {"title", "ids"} while Orion has a screen laid out as a report
        self._next = 1

    # HQ and the desk view are separate screens: every object, board and command belongs to one ("on")
    @property
    def board(self):
        return self.boards["hq"]

    @board.setter
    def board(self, v):
        self.boards["hq"] = v

    @property
    def active(self):           # HQ is open
        return time.time() - self.seen["hq"] < 3

    @property
    def desk_active(self):      # the desk view is open
        return time.time() - self.seen["desk"] < 3

    @property
    def last_seen_page(self):
        return max(self.seen.values())

    def on_of(self, oid):
        return next((o.get("on", "hq") for o in self.objects if o["id"] == oid), "hq")

    # ---------- objects ----------
    def _emit(self, ev):
        with self.cond:
            self.seq += 1
            self.events.append((self.seq, ev))
            self.events = self.events[-200:]
            self.cond.notify_all()

    def add(self, kind, on="hq", **data):
        on = "desk" if on == "desk" else "hq"
        board = self.boards[on]
        if on == "hq" and kind != "reply" and self.reply_id and time.time() - getattr(self, "reply_t", 0) < 180 and "parent" not in data:
            data["parent"] = self.reply_id   # made for the question being answered: tie it to that answer
        if board is not None and kind != "reply":
            data["inboard"] = 1   # part of the report on screen
        obj = {"id": f"o{self._next}", "kind": kind, "on": on, **{k: v for k, v in data.items() if v not in (None, "", [])}}
        self._next += 1
        self.objects = (self.objects + [obj])[-60:]
        if board is not None and kind != "reply":
            board["ids"].append(obj["id"])
        self._emit({"type": "add", "obj": obj})
        return obj["id"]

    def update(self, oid, **patch):
        for o in self.objects:
            if o["id"] == oid:
                o.update(patch)
                self._emit({"type": "update", "id": oid, "patch": patch, "on": o.get("on", "hq")})
                return True
        return False

    def command(self, what, on=None, **more):
        if on is None:
            on = self.on_of(more["id"]) if more.get("id") else "hq"
        on = "desk" if on == "desk" else "hq"
        if what == "calibrate":
            more["region"] = list(SPACE_REGION)
        if what == "clear":
            self.objects = [o for o in self.objects if o.get("pinned") or o.get("on", "hq") != on]
            self.boards[on] = None
        if what == "board":   # Orion takes over a screen: a clean full screen layout it fills with tiles
            self.boards[on] = {"title": more.get("title", ""), "sub": more.get("sub", ""), "ids": []}
        if what == "home":
            self.boards[on] = None
        if what == "close" and more.get("id"):
            self.objects = [o for o in self.objects if o["id"] != more["id"]]
        self._emit({"type": "cmd", "do": what, "on": on, **more})

    def send_to(self, oid, on):
        """Moves an object from HQ to the desk view or back."""
        on = "desk" if on == "desk" else "hq"
        for o in self.objects:
            if o["id"] == oid:
                if o.get("on", "hq") == on:
                    return True
                self._emit({"type": "cmd", "do": "close", "id": oid, "on": o.get("on", "hq")})
                o["on"] = on
                o.pop("inboard", None)
                o.pop("parent", None)
                self._emit({"type": "add", "obj": dict(o)})
                return True
        return False

    def find(self, name):
        """The object a spoken name means: a built in widget, else the newest object whose title or kind matches."""
        n = re.sub(r"^(?:the|my|that|this)\s+", "", name.lower().strip())
        n = re.sub(r"\s+(?:card|widget|panel|object|window|box|thing)$", "", n)
        for wid, words in WIDGETS.items():
            if n in words:
                return wid
        for o in reversed(self.objects):
            hay = " ".join(str(o.get(k, "")) for k in ("title", "label", "kind", "q")).lower()
            if n and (n in hay or all(w in hay for w in n.split())):
                return o["id"]
        if n in ("last", "last one", "newest", "it", "that", "this") and self.objects:
            return self.objects[-1]["id"]
        return None

    # ---------- what Orion says becomes objects ----------
    def on_chat(self, who, text):
        """jarvis_chatui feeds every line here. A request opens a reply card; Orion's answer fills it in."""
        if not self.active:
            return
        if who == "you":
            self.reply_id = None
            self.reply_id = self.add("reply", q=text, text="")
            self.reply_t = time.time()
        elif who == "atlas":
            if self.reply_id and self.update(self.reply_id, text=text):
                return
            self.reply_id = self.add("reply", text=text)

    # ---------- hands ----------
    def wants_webcam(self):   # only HQ follows the webcam
        return self.active

    def wants_desk(self):     # only the desk view follows the desk camera
        return self.desk_active

    def feed_webcam(self, hands, captured=None):
        """hands: [landmarks] or [(landmarks, "Left"/"Right")] from the monitor webcam, already mirrored."""
        x0, y0, x1, y1 = SPACE_REGION
        out = []
        for h in hands:
            lm, side = (h if isinstance(h, tuple) and len(h) == 2 and isinstance(h[1], str) else (h, ""))
            out.append({"pts": [[round((x - x0) / (x1 - x0), 4), round((y - y0) / (y1 - y0), 4)] for x, y in lm], "side": side})
        self._hands("webcam", out, captured)

    def feed_desk(self, hands, captured=None):
        """hands: [[(x, y) on the mat 0..1 or None] * 21] from the desk camera."""
        out = []
        for pts in hands:
            if any(p is None for p in pts):
                continue
            out.append({"pts": [[round(p[0], 4), round(p[1], 4)] for p in pts]})
        self._hands("desk", out, captured)

    def _hands(self, src, out, captured=None):
        with self.cond:
            self.hands[src], self.hands_t[src] = out, time.time()
            self.captured[src] = captured or self.hands_t[src]
            self.hands_seq[src] += 1
            self.cond.notify_all()

    # ---------- web ----------
    def register(self, bridge, act=None, open_url=None):
        space = self

        def send(h, code, body, ctype):
            if isinstance(body, str):
                body = body.encode("utf-8")
            h.send_response(code)
            h.send_header("Content-Type", ctype)
            h.send_header("Content-Length", str(len(body)))
            h.send_header("Cache-Control", "no-store")
            h.end_headers()
            h.wfile.write(body)

        def page(h, q):
            with open(os.path.join(HERE, "hq.html"), encoding="utf-8") as f:
                send(h, 200, f.read(), "text/html; charset=utf-8")

        def state(h, q):
            view = "desk" if q.get("view") == "desk" else "hq"
            send(h, 200, json.dumps({"objects": [o for o in space.objects if o.get("on", "hq") == view], "seq": space.seq,
                                     "source": "desk" if view == "desk" else "webcam", "region": list(SPACE_REGION),
                                     "board": space.boards[view]}), "application/json")

        def stream(h, q):
            h.send_response(200)
            h.send_header("Content-Type", "text/event-stream")
            h.send_header("Cache-Control", "no-store")
            h.end_headers()
            view = "desk" if q.get("view") == "desk" else "hq"
            src = "desk" if view == "desk" else "webcam"    # each page gets its own camera's hands, nothing else
            space.seen[view] = time.time()
            seen_ev, seen_hands = space.seq, -1
            try:
                while True:
                    with space.cond:
                        space.cond.wait(timeout=0.5)
                        evs = [e for s, e in space.events if s > seen_ev and space._view_of(e) == view]
                        seen_ev = space.seq
                        hands = None
                        if space.hands_seq[src] != seen_hands:
                            seen_hands = space.hands_seq[src]
                            hands = space.hands[src] if time.time() - space.hands_t[src] < 0.5 else []
                    msg = {"src": src}
                    if evs:
                        msg["ev"] = evs
                    if hands is not None:
                        msg["hands"] = hands
                        msg["ct"] = int(space.captured[src] * 1000)
                    h.wfile.write(("data: " + json.dumps(msg) + "\n\n").encode())
                    h.wfile.flush()
                    space.seen[view] = time.time()
            except Exception:
                return

        def file(h, q):
            real = allowed_file(q.get("path", ""))
            if not real:
                return send(h, 404, "not a file Space can show", "text/plain")
            with open(real, "rb") as f:
                data = f.read(200_000_000)
            send(h, 200, data, TYPES[os.path.splitext(real)[1].lower()])

        def push(h, q):
            kind = q.pop("kind", "card")
            q.pop("token", None)
            if q.get("path"):   # a file on the PC: shown through /space/file, its kind from its type
                import urllib.parse
                real = allowed_file(q["path"])
                if not real:
                    return send(h, 400, "Space can't show that file (wrong folder or type)", "text/plain")
                ext = os.path.splitext(real)[1].lower()
                if kind in ("file", "card"):
                    kind = FILE_KINDS.get(ext, "doc")
                q["url"] = "/space/file?path=" + urllib.parse.quote(real)
                q.setdefault("title", os.path.basename(real))
                q["ext"] = ext
                if kind in ("doc", "code", "table") and os.path.getsize(real) < 400_000:
                    q["body"] = open(real, encoding="utf-8", errors="replace").read()
                    if kind == "table":
                        q["csv"] = q.pop("body")
                q.pop("path")
            for k in ("items",):
                if isinstance(q.get(k), str):
                    try:
                        q[k] = json.loads(q[k])
                    except Exception:
                        q[k] = [i.strip() for i in q[k].split("\n") if i.strip()]
            if q.get("on") not in ("desk", None):
                q.pop("on")
            oid = space.add(kind, **q)
            send(h, 200, oid, "text/plain")

        def cmd(h, q):
            q.pop("token", None)
            space.command(q.pop("do", ""), **{k: v for k, v in q.items() if k in ("title", "sub", "on", "id")})
            send(h, 200, "ok", "text/plain")

        def do(h, q):   # buttons on objects
            what = q.get("say", "")
            if q.get("url") and open_url:
                threading.Thread(target=open_url, args=(q["url"],), daemon=True).start()
            elif what and act:
                threading.Thread(target=act, args=(what,), daemon=True).start()
            send(h, 200, "ok", "text/plain")

        def region(h, q):   # reach calibration from the page
            global SPACE_REGION
            try:
                r = tuple(float(v) for v in str(q.get("region", "")).split(","))
                if len(r) == 4 and 0 <= r[0] < r[2] <= 1.2 and -0.2 <= r[1] < r[3] <= 1.2:
                    SPACE_REGION = r
                    save_setting("SPACE_REGION", r)
                    _log(f"reach saved: {r}")
                    return send(h, 200, "ok", "text/plain")
            except Exception:
                pass
            send(h, 400, "bad region", "text/plain")

        bridge.routes.update({"/space/region": region, "/space": page, "/space/state": state, "/space/stream": stream,
                              "/space/push": push, "/space/cmd": cmd, "/space/do": do,
                              "/space/file": file})

    # keep "active" honest when the page closes without a clean disconnect
    @staticmethod
    def _view_of(ev):
        if ev.get("type") == "add":
            return ev["obj"].get("on", "hq")
        return ev.get("on", "hq")

    def watch(self):   # "active" is worked out from when each page was last seen; nothing to keep in sync now
        while True:
            time.sleep(60)


def save_setting(name, value):
    path = os.path.join(HERE, "local_settings.py")
    try:
        lines = open(path, encoding="utf-8").read().splitlines()
    except OSError:
        lines = []
    lines = [l for l in lines if not re.match(rf"\s*{name}\s*=", l)] + [f"{name} = {value!r}"]
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")


def jarvis_screen(mons, projector=None):
    """The Orion monitor (where HQ goes): JARVIS_DISPLAY if you set it (the setup wizard does). Otherwise the biggest
    screen that is neither your main one nor the projector; with just two screens, the second one; with one, the main."""
    try:
        import jarvis_desk
        named = jarvis_desk.find_named(mons, JARVIS_DISPLAY_NAME)
        if named:
            return named
    except Exception:
        pass
    if JARVIS_DISPLAY is not None and JARVIS_DISPLAY < len(mons):
        return mons[JARVIS_DISPLAY]
    others = [m for m in mons if not m[4] and not (projector and tuple(m[:4]) == tuple(projector[:4]))]
    if others:
        return max(others, key=lambda m: m[2] * m[3])
    others = [m for m in mons if not m[4]]
    if others:
        return max(others, key=lambda m: m[2] * m[3])
    return next((m for m in mons if m[4]), None)


def route_space(t):
    sp = CURRENT
    if sp is not None and sp.objects:   # HQ <-> desk view: "put that on the desk", "send the chart back to hq"
        m = re.fullmatch(r"(?:put|send|move|throw|project|show) (.+?) (?:on|to|onto) (?:the |my )?(desk|mat|projector)(?: view| screen)?", t) or \
            re.fullmatch(r"(?:put|send|move|bring|throw) (.+?) (?:back )?(?:to|on|onto) (?:the )?(hq|glass|orion screen|main hq)", t)
        if m:
            oid = sp.find(m.group(1))
            if oid and not oid.startswith("w:") and oid in [o["id"] for o in sp.objects]:
                return ("space_obj", ("sendto", oid, "hq" if m.group(2) in ("hq", "glass", "orion screen", "main hq") else "desk"))
    if sp is not None and sp.active:   # talking about something on the glass screen
        m = re.fullmatch(r"(?:close|remove|hide|dismiss|get rid of|throw away|kill) (.+)", t)
        if m and sp.find(m.group(1)):
            return ("space_obj", ("close", sp.find(m.group(1)), None))
        m = re.fullmatch(r"(?:move|put|send|drag|slide) (.+?) (?:to |into |in )?(?:the )?(" + "|".join(SPOTS) + r")(?: corner| side| of the screen)?", t)
        if m and sp.find(m.group(1)):
            return ("space_obj", ("move", sp.find(m.group(1)), m.group(2)))
        m = re.fullmatch(r"(?:make|scale) (.+?) (bigger|larger|huge|smaller|tiny|normal(?: size)?)", t) or \
            re.fullmatch(r"(zoom in on|blow up|shrink) (.+)", t)
        if m:
            name, how = (m.group(1), m.group(2)) if not m.group(1).startswith(("zoom", "blow", "shrink")) else (m.group(2), m.group(1))
            if sp.find(name):
                return ("space_obj", ("scale", sp.find(name), how))
        m = re.fullmatch(r"(?:bring up|focus on|pull up|show me|open) (.+)", t)
        if m and sp.find(m.group(1)) and sp.find(m.group(1)) in WIDGETS or (m and any(o["id"] == sp.find(m.group(1)) for o in sp.objects)):
            return ("space_obj", ("front", sp.find(m.group(1)), None))
        m = re.fullmatch(r"(?:add|put|show)(?: me)? (?:my |the )?(agenda|calendar|schedule|system stats|system|stats|notes|inbox|timer|music|clock)(?: (?:on|to) (?:the )?(?:space|jarvis screen|screen|glass))?", t)
        if m:
            wid = next(w for w, words in WIDGETS.items() if m.group(1).split()[0] in words or m.group(1) in words)
            return ("space_obj", ("widget", wid, None))
    if re.match(r"(?:visualize|visualise|chart|graph|plot|diagram|map out|draw|sketch|show (?:me )?(?:a |the )?(?:chart|graph|diagram|map|table|timeline|mind ?map|3d|model|picture|breakdown|comparison|flowchart)|make (?:me )?(?:a |an )?(?:chart|graph|diagram|table|timeline|mind ?map|flowchart|visual))\b", t):
        return ("space_visual", t)
    m = re.fullmatch(r"(?:show|open|put|load) (.+\.(?:png|jpe?g|gif|webp|svg|glb|gltf|stl|pdf|csv|md|txt|mp4|webm|mov))(?: on (?:the )?(?:space|screen|jarvis screen))?", t)
    if m:
        return ("space_file", m.group(1))
    if re.fullmatch(r"(?:open|start|show|launch) (?:the |atlas )?space|space mode|(?:open )?atlas space|workspace mode", t):
        return ("space_open", None)
    if re.fullmatch(r"(?:calibrate|fit|set up|tune) (?:my |the )?(?:hands|hand tracking|reach|space to my reach)|hand calibration", t):
        return ("space_cmd", "calibrate")
    if re.fullmatch(r"(?:unfocus|exit focus|stop focusing|unzoom)", t) and sp is not None and sp.active:
        return ("space_cmd", "unfocus")
    m = re.fullmatch(r"focus (?:on )?(.+)", t)
    if m and sp is not None and sp.active and sp.find(m.group(1)):
        return ("space_obj", ("front", sp.find(m.group(1)), None))
    if re.fullmatch(r"(?:close|stop|hide) (?:the )?space|space off", t):
        return ("space_close", None)
    if re.fullmatch(r"(?:pull|bring|gather) (?:everything|it all|all of it|them all|it) (?:together|in|here|to me)|gather (?:up|everything)|stack (?:everything|it all)(?: up)?", t):
        return ("space_cmd", "gather")
    if re.fullmatch(r"(?:spread|lay) (?:everything|it all|them|it) (?:out|apart)|spread out|scatter(?: everything)?|organize the space", t):
        return ("space_cmd", "scatter")
    if sp is not None and sp.board is not None and re.fullmatch(r"(?:back to (?:hq|home|normal)|go (?:back|home)|close (?:the |this )?(?:report|board|dashboard)|exit (?:the )?(?:report|board)|home(?: screen)?)", t):
        return ("space_cmd", "home")
    if re.fullmatch(r"(?:clear|clean|empty|wipe) (?:the |my )?(?:space|desk|board|hq|screen|tiles)", t):
        return ("space_cmd", "clear")
    return None
