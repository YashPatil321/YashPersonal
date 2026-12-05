"""
How Orion knows you: your whole Obsidian vault, your words, your habits.

  Vault recall      Every note is indexed (BM25, local, nothing leaves the PC). Each question you ask Claude carries the
                    few passages from your vault that matter for it, so answers use what you've written without you
                    having to say "check my notes".
  About Yash        A profile note (Jarvis/Profile.md) Orion keeps up to date from your vault, your conversations and
                    your habits: who you are, your people, projects, goals, routines and what's going on right now. It
                    rides along with every question. Rebuilt every night; "update what you know about me" does it now,
                    "what do you know about me" says it, and you can edit the note yourself (Orion keeps your edits).
  Ears              The names and words that matter in your vault (people, teams, projects, places), weighted by how
                    recently you wrote about them, go to speech recognition so it spells them right. Corrections stick:
                    "it's Anvay, not and vey" teaches it what it misheard, and it fixes that every time after.
  Your phrasing     When something you said went to Claude and you then rephrased it into a command Orion knows,
                    Orion learns your way of saying it. Small slips ("paws the music") match commands you use a lot.
  Habits            Orion notices what you do at about the same time on most days (focus at 4 on weekdays, a playlist
                    when you get home) and offers it then. "No" skips today, "stop suggesting that" turns it off.
"""

import difflib
import json
import math
import os
import re
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, ".cache")
PROFILE_REL = "Jarvis/Profile.md"
FIXES_FILE = os.path.join(HERE, ".heard_fixes.json")       # misheard phrase -> what you actually said
PHRASES_FILE = os.path.join(HERE, ".phrases.json")         # your phrasings -> the command they mean
HABITS_FILE = os.path.join(HERE, ".habits.jsonl")          # every command, with when
HABIT_STATE = os.path.join(HERE, ".habits_state.json")     # offers made, turned off

KNOW = True                  # vault recall + profile in every question
RECALL_CHARS = 1800          # how much vault text rides along with a question
PROFILE_CHARS = 3200
SKIP_DIRS = {".obsidian", ".trash", ".git", "node_modules", "attachments", "Attachments", "templates", "Templates"}

STOP = set("""a about above after again against all am an and any are as at be because been before being below between both
but by can could did do does doing down during each few for from further had has have having he her here hers herself him
himself his how i if in into is it its itself just let me more most my myself no nor not now of off on once only or other
our ours ourselves out over own same she should so some such than that the their theirs them themselves then there these
they this those through to too under until up very was we were what when where which while who whom why will with would you
your yours yourself yourselves orion jarvis yeah okay ok like get got go going gonna want need know think make made also
really thing things one two today tomorrow yesterday week day time""".split())

# common English words that are never "names" even when capitalized at a sentence start
COMMON = STOP | set("""monday tuesday wednesday thursday friday saturday sunday january february march april may june july
august september october november december jan feb mar apr jun jul aug sep sept oct nov dec mr mrs ms dr st app the this that what when where why how note notes daily log brief todo done
inbox memory summary tags type source sources related see also new old good great first last next""".split())


def _log(msg):
    print(time.strftime("[%H:%M:%S] ") + "know: " + str(msg), flush=True)


def words(text):
    return [w for w in re.findall(r"[a-z0-9][a-z0-9']+", text.lower()) if w not in STOP and len(w) > 1]


# ================= vault recall =================
class VaultIndex:
    """BM25 over every note, split into passages. Rebuilds only the notes that changed."""

    def __init__(self, root):
        self.root = root
        self.files = {}          # rel -> (mtime, [passage ids])
        self.passages = []       # [(rel, heading, text, tf dict, length)] (None when removed)
        self.df = {}
        self.lock = threading.Lock()
        self.ready = False
        self.built = 0.0

    def _walk(self):
        for dirpath, dirs, files in os.walk(self.root):
            dirs[:] = [d for d in dirs if not d.startswith(".") and d not in SKIP_DIRS]
            for fn in files:
                if fn.endswith(".md"):
                    p = os.path.join(dirpath, fn)
                    yield os.path.relpath(p, self.root).replace("\\", "/"), p

    @staticmethod
    def split(text, title):
        """Passages of about 700 characters, each tagged with the heading it sits under."""
        text = re.sub(r"^---\n.*?\n---\n", "", text, flags=re.S)   # frontmatter
        out, head, buf = [], title, []

        def flush():
            body = "\n".join(buf).strip()
            if len(body) > 20:
                out.append((head, body))
        for line in text.splitlines():
            m = re.match(r"#{1,4}\s+(.*)", line)
            if m:
                flush()
                buf, head = [], f"{title} > {m.group(1).strip()}"
                continue
            buf.append(line)
            if sum(len(x) for x in buf) > 700 and not line.strip():
                flush()
                buf = []
        flush()
        return out

    def refresh(self):
        seen = set()
        changed = 0
        for rel, p in self._walk():
            seen.add(rel)
            try:
                m = os.path.getmtime(p)
                if rel in self.files and self.files[rel][0] == m:
                    continue
                if os.path.getsize(p) > 400_000:
                    continue
                text = open(p, encoding="utf-8", errors="replace").read()
            except OSError:
                continue
            title = os.path.splitext(os.path.basename(rel))[0]
            with self.lock:
                self._drop(rel)
                ids = []
                for head, body in self.split(text, title):
                    tf = {}
                    for w in words(head + " " + body):
                        tf[w] = tf.get(w, 0) + 1
                    for w in tf:
                        self.df[w] = self.df.get(w, 0) + 1
                    ids.append(len(self.passages))
                    self.passages.append((rel, head, body, tf, sum(tf.values())))
                self.files[rel] = (m, ids)
            changed += 1
        with self.lock:
            for rel in [r for r in self.files if r not in seen]:
                self._drop(rel)
                del self.files[rel]
            if len(self.passages) > 4 * max(1, sum(1 for x in self.passages if x)):   # lots of holes: compact
                self._compact()
        self.ready, self.built = True, time.time()
        return changed

    def _drop(self, rel):
        old = self.files.get(rel)
        if not old:
            return
        for i in old[1]:
            pa = self.passages[i]
            if pa:
                for w in pa[3]:
                    self.df[w] = self.df.get(w, 1) - 1
                self.passages[i] = None

    def _compact(self):
        keep = [p for p in self.passages if p]
        self.passages = keep
        idx = {}
        for i, p in enumerate(keep):
            idx.setdefault(p[0], []).append(i)
        self.files = {rel: (self.files[rel][0], idx.get(rel, [])) for rel in self.files}

    def search(self, query, k=5, k1=1.4, b=0.75):
        q = words(query)
        if not q or not self.ready:
            return []
        with self.lock:
            live = [p for p in self.passages if p]
            n = len(live) or 1
            avg = sum(p[4] for p in live) / n
            now = time.time()
            scored = []
            for i, p in enumerate(self.passages):
                if not p:
                    continue
                tf, ln = p[3], p[4] or 1
                s = 0.0
                for w in q:
                    f = tf.get(w)
                    if f:
                        idf = math.log(1 + (n - self.df.get(w, 0) + .5) / (self.df.get(w, 0) + .5))
                        s += idf * f * (k1 + 1) / (f + k1 * (1 - b + b * ln / avg))
                if s <= 0:
                    continue
                low = p[1].lower()
                s *= 1 + 0.35 * sum(1 for w in q if w in low)          # the note or heading is about it
                age = (now - self.files.get(p[0], (now,))[0]) / 86400
                s *= 1 + 0.25 / (1 + age / 14)                        # what you wrote lately counts a bit more
                scored.append((s, i))
        scored.sort(reverse=True)
        out, per = [], {}
        for s, i in scored:
            p = self.passages[i]
            if p[0] in (PROFILE_REL, "Jarvis/Memory.md"):   # those ride along whole already
                continue
            if per.get(p[0], 0) >= 2:   # at most 2 passages per note, so one long note can't crowd out the rest
                continue
            per[p[0]] = per.get(p[0], 0) + 1
            out.append({"note": p[0], "where": p[1], "text": p[2], "score": round(s, 2)})
            if len(out) >= k:
                break
        return out

    def recall(self, query, max_chars=RECALL_CHARS):
        """The passages for one question, ready to put in a prompt."""
        hits = self.search(query, k=6)
        if not hits:
            return ""
        top = hits[0]["score"]
        parts, used = [], 0
        for h in hits:
            if h["score"] < top * 0.35:   # a weak match is noise, not context
                break
            t = re.sub(r"\n{3,}", "\n\n", h["text"]).strip()
            t = t[:700]
            block = f"[{h['note']} :: {h['where']}]\n{t}"
            if used + len(block) > max_chars:
                break
            parts.append(block)
            used += len(block)
        return "\n\n".join(parts)

    # names for the ears
    def names(self, n=30, days=60):
        """The proper names in the vault that matter now: note titles, [[links]], aliases and capitalized words
        that keep coming up, ranked by how often and how recently you wrote them."""
        score = {}
        now = time.time()
        with self.lock:
            items = [(rel, m) for rel, (m, _) in self.files.items()]
        lower = set()   # words you also write in lowercase are ordinary words, not names ("Worked", "Season")
        texts = {}
        for rel, m in items:
            try:
                texts[rel] = open(os.path.join(self.root, rel), encoding="utf-8", errors="replace").read()[:60_000]
            except OSError:
                continue
            lower.update(re.findall(r"\b[a-z][a-z']{2,}\b", texts[rel]))

        def proper(w):
            return _namey(w) and not all(x.lower() in lower for x in w.split())
        for rel, m in items:
            age = (now - m) / 86400
            weight = 1.0 + 3.0 / (1 + age / 7) if age < days else 0.3
            title = os.path.splitext(os.path.basename(rel))[0]
            if proper(title):
                score[title] = score.get(title, 0) + 2 * weight
            text = texts.get(rel)
            if text is None:
                continue
            for link in re.findall(r"\[\[([^\]|#]+)", text):
                link = link.strip()
                if _namey(link):
                    score[link] = score.get(link, 0) + weight
            for al in re.findall(r"^aliases:\s*\[?(.+?)\]?$", text, flags=re.M):
                for a in al.split(","):
                    a = a.strip(" '\"")
                    if _namey(a):
                        score[a] = score.get(a, 0) + 2 * weight
            # capitalized words not at the start of a sentence
            body = re.sub(r"(?m)^\s*(?:[-*]\s+)?(?:\d{1,2}:\d{2}\s+)?", "", text)   # bullets and log times
            for w in re.findall(r"(?<![.!?\n]\s)(?<!^)\b([A-Z][a-zA-Z']{1,}(?: [A-Z][a-zA-Z']{2,})?)", body):
                if proper(w):
                    score[w] = score.get(w, 0) + 0.25 * weight
        ranked = sorted(score.items(), key=lambda x: -x[1])
        out = []
        for name, s in ranked:
            if s < 0.75:
                break
            if not any(name.lower() == o.lower() for o in out):
                out.append(name)
            if len(out) >= n:
                break
        return out


def _namey(s):
    s = s.strip()
    if not s or len(s) > 30 or len(s.split()) > 3 or re.search(r"\d{4}-\d{2}|[/\\:]", s):
        return False
    ws = s.split()
    if len(ws) == 1 and len(s) < 3:
        return False
    return all(w[:1].isupper() or w.isupper() for w in ws) and not all(w.lower() in COMMON for w in ws)


# ================= what it misheard =================
def load_json(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def save_json(path, data):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=1)
    os.replace(tmp, path)


def sounds_alike(heard, right):
    """It has to sound alike ("and vey" / "Anvay"): "I said pause not stop" is a different word, not a mishearing."""
    sq = lambda x: re.sub(r"[^a-z0-9]", "", x.lower())
    return difflib.SequenceMatcher(None, sq(heard), sq(right)).ratio() >= 0.5 and not all(w in STOP for w in heard.lower().split())


def add_fix(heard, right):
    """Speech recognition wrote `heard` when you said `right`: fix it from now on."""
    heard, right = heard.strip().lower(), right.strip()
    if right == right.lower():   # said out loud it arrives lowercase: names get capitals
        right = " ".join(w[:1].upper() + w[1:] for w in right.split())
    if not heard or not right or heard == right.lower() or len(heard) < 3 or len(heard.split()) > 4:
        return False
    if not sounds_alike(heard, right):
        _log(f"not a mishearing, skipped: '{heard}' -> '{right}'")
        return False
    fixes = load_json(FIXES_FILE, {})
    fixes[heard] = right
    save_json(FIXES_FILE, fixes)
    _log(f"heard '{heard}' means '{right}' from now on")
    return True


_FIX_CACHE = {"mtime": None, "rx": None, "map": {}}


def apply_fixes(text):
    """Puts right what it has misheard before (whole words only)."""
    try:
        m = os.path.getmtime(FIXES_FILE)
    except OSError:
        return text
    if m != _FIX_CACHE["mtime"]:
        fixes = load_json(FIXES_FILE, {})
        keys = sorted(fixes, key=len, reverse=True)
        _FIX_CACHE.update(mtime=m, map={k.lower(): v for k, v in fixes.items()},
                          rx=re.compile(r"\b(" + "|".join(re.escape(k) for k in keys) + r")\b", re.I) if keys else None)
    rx = _FIX_CACHE["rx"]
    return rx.sub(lambda mm: _FIX_CACHE["map"].get(mm.group(1).lower(), mm.group(1)), text) if rx else text


# ================= your phrasing =================
def norm(t):
    t = re.sub(r"[^\w\s']", " ", t.lower())
    t = re.sub(r"^\s*(hey\s+)?(jarvis|orion|atlas)\s*", "", t)
    t = re.sub(r"\b(please|can you|could you|for me|real quick|um|uh|like)\b", " ", t)
    return re.sub(r"\s+", " ", t).strip()


class Phrases:
    """Commands you use, how you say them, and what your own phrasings map to."""

    def __init__(self):
        d = load_json(PHRASES_FILE, {})
        self.known = d.get("known", {})      # normalized phrase that routed -> times used
        self.alias = d.get("alias", {})      # your phrasing -> a phrase that routes
        self.lock = threading.Lock()
        self.last_miss = None                # (phrase, time) the last thing that went to Claude
        self._dirty = 0

    def save(self):
        with self.lock:
            if len(self.known) > 600:   # keep the ones you use
                self.known = dict(sorted(self.known.items(), key=lambda x: -x[1])[:400])
            save_json(PHRASES_FILE, {"known": self.known, "alias": self.alias})

    def routed(self, text):
        """A line Orion handled itself."""
        n = norm(text)
        if not n or len(n.split()) > 10:
            return
        with self.lock:
            self.known[n] = self.known.get(n, 0) + 1
            miss = self.last_miss
            self.last_miss = None
        # you said something it didn't get, then said it again in a way it did: that's what you meant
        if miss and time.time() - miss[1] < 25 and miss[0] != n and len(miss[0].split()) <= 8:
            sim = difflib.SequenceMatcher(None, miss[0], n).ratio()
            shared = set(words(miss[0])) & set(words(n))
            if sim >= 0.5 or shared:
                with self.lock:
                    self.alias[miss[0]] = n
                _log(f"learned your phrasing: '{miss[0]}' means '{n}'")
        self._dirty += 1
        if self._dirty >= 5 or miss:
            self._dirty = 0
            self.save()

    def missed(self, text):
        """A line that went to Claude."""
        n = norm(text)
        if n:
            self.last_miss = (n, time.time())

    def resolve(self, text, route):
        """A phrase that routes, for a line that didn't: your learned phrasing first, then a close match to a
        command you use often (short lines only, so a real question never gets turned into a command)."""
        n = norm(text)
        if not n:
            return None
        if n in self.alias:
            return self.alias[n]
        ws = n.split()
        if not (1 < len(ws) <= 6):
            return None
        best, score = None, 0.0
        for k, c in self.known.items():
            if c < 2 or abs(len(k.split()) - len(ws)) > 1:
                continue
            r = difflib.SequenceMatcher(None, n, k).ratio()
            if r > score:
                best, score = k, r
        if best and score >= 0.88 and route(best):
            return best
        return None

    def forget(self, text):
        n = norm(text)
        with self.lock:
            hit = self.alias.pop(n, None)
        self.save()
        return hit


# ================= habits =================
SAFE_HABITS = {"spotify_play", "music_play", "focus", "app", "site", "hq", "hq_open", "due", "mail_check", "weather",
               "pregame", "training", "journal", "protocol", "layout", "weekly", "season", "what_now"}


class Habits:
    """What you do at about the same time most days, so Orion can offer it before you ask."""

    def __init__(self, clock=time.time):
        self.clock = clock
        self.state = load_json(HABIT_STATE, {"off": [], "offered": {}})
        self.lock = threading.Lock()

    def record(self, action, arg):
        if action not in SAFE_HABITS or (action == "focus" and not isinstance(arg, int)):   # "focus chrome" is a window
            return
        try:
            a = json.dumps(arg) if not isinstance(arg, str) else arg
        except Exception:
            return
        if len(a) > 200:
            return
        with self.lock, open(HABITS_FILE, "a", encoding="utf-8") as f:
            f.write(json.dumps({"t": self.clock(), "action": action, "arg": a}) + "\n")

    def _rows(self, days=28):
        cut = self.clock() - days * 86400
        out = []
        try:
            for line in open(HABITS_FILE, encoding="utf-8"):
                try:
                    r = json.loads(line)
                    if r["t"] >= cut:
                        out.append(r)
                except Exception:
                    continue
        except OSError:
            pass
        return out

    def patterns(self, min_days=4):
        """[{action, arg, minute (of day), weekday (True/False/None for every day), days}]"""
        groups = {}
        for r in self._rows():
            lt = time.localtime(r["t"])
            groups.setdefault((r["action"], r["arg"]), []).append((time.strftime("%Y-%m-%d", lt), lt.tm_hour * 60 + lt.tm_min, lt.tm_wday < 5))
        out = []
        for (action, arg), hits in groups.items():
            first = {}
            for day, minute, wk in sorted(hits):
                first.setdefault(day, (minute, wk))   # the first time that day
            if len(first) < min_days:
                continue
            mins = sorted(m for m, _ in first.values())
            med = mins[len(mins) // 2]
            near = [(m, wk) for m, wk in first.values() if abs(m - med) <= 30]
            if len(near) < min_days:
                continue
            wkd = sum(1 for _, wk in near if wk)
            kind = True if wkd >= 0.85 * len(near) else False if wkd <= 0.15 * len(near) else None
            out.append({"action": action, "arg": arg, "minute": int(sum(m for m, _ in near) / len(near)),
                        "weekday": kind, "days": len(near)})
        return sorted(out, key=lambda p: p["minute"])

    def due(self, done_today):
        """A habit whose time is now, that you haven't done yet today and that wasn't offered today. Or None."""
        lt = time.localtime(self.clock())
        now_min, today, wk = lt.tm_hour * 60 + lt.tm_min, time.strftime("%Y-%m-%d", lt), lt.tm_wday < 5
        for p in self.patterns():
            key = f"{p['action']}|{p['arg']}"
            if key in self.state["off"] or self.state["offered"].get(key) == today:
                continue
            if p["weekday"] is not None and p["weekday"] != wk:
                continue
            if not (p["minute"] - 6 <= now_min <= p["minute"] + 10):
                continue
            if done_today(p["action"], p["arg"]):
                continue
            return p
        return None

    def done_today(self, action, arg):
        today = time.strftime("%Y-%m-%d")
        return any(r["action"] == action and r["arg"] == arg and time.strftime("%Y-%m-%d", time.localtime(r["t"])) == today
                   for r in self._rows(days=1))

    def mark_offered(self, p):
        with self.lock:
            self.state["offered"][f"{p['action']}|{p['arg']}"] = time.strftime("%Y-%m-%d")
            save_json(HABIT_STATE, self.state)

    def turn_off(self, p):
        with self.lock:
            key = f"{p['action']}|{p['arg']}"
            if key not in self.state["off"]:
                self.state["off"].append(key)
            save_json(HABIT_STATE, self.state)

    def summary(self):
        lines = []
        for p in self.patterns():
            h, m = divmod(p["minute"], 60)
            when = "weekdays" if p["weekday"] is True else "weekends" if p["weekday"] is False else "most days"
            lines.append(f"- {when} around {(h % 12) or 12}:{m:02d} {'PM' if h >= 12 else 'AM'}: {describe(p['action'], p['arg'])} ({p['days']} days)")
        return "\n".join(lines)


def describe(action, arg):
    try:
        a = json.loads(arg) if arg and arg[:1] in "[{\"0123456789tfn" else arg
    except Exception:
        a = arg
    text = {"spotify_play": f"play {a}" if a else "put music on", "music_play": "put music on",
            "focus": f"start a {a} minute focus session" if a else "start a focus session", "app": f"open {a}",
            "site": f"open {a}", "hq": "open HQ", "hq_open": "open HQ", "due": "go over what's due",
            "mail_check": "check your email", "weather": "check the weather", "pregame": "start your pregame",
            "training": "pull up your training", "journal": "journal", "protocol": f"run {a}" if a else "run your protocol",
            "layout": f"set up your {a} layout" if a else "set up your windows", "weekly": "do your weekly review",
            "season": "go over the season", "what_now": "figure out what's next"}.get(action)
    return text or f"{action} {a or ''}".strip()


# ================= the profile =================
def profile_prompt(vault_root, habits_text, recent_convos, old_profile):
    return (
        f"You keep a profile of Yash for his voice assistant Orion. His Obsidian vault is at {vault_root}. Read it with "
        "Glob, Grep and Read: Jarvis/Memory.md, the last 14 daily notes in Daily/, Jarvis/Conversations (if it exists), "
        "Soccer/, Wiki/ (people, projects), Claude/Chats only if you need detail, and any note edited in the last two weeks. "
        "Then write the profile: plain facts, short lines, no fluff, nothing you can't back up from the notes.\n\n"
        "Use exactly these sections:\n"
        "# About Yash\n(one paragraph: who he is, school, what he's building, what he's aiming for)\n"
        "## People\n(- Name: who they are to him, one line each; family, friends, coaches, teammates, business contacts)\n"
        "## Projects and goals\n(- what, where it stands now)\n"
        "## Right now\n(this week and next: deadlines, games, applications, what's on his mind)\n"
        "## Routines and habits\n(when he does what)\n"
        "## Preferences\n(how he likes things: music, how Orion should talk, food, tools)\n"
        "## Words and names\n(names, teams, products, places he says, with spelling, comma separated)\n\n"
        "If the current profile has lines marked (Yash) he wrote them himself: keep them word for word. Drop facts that "
        "are no longer true. Stay under 3000 characters. Reply with ONLY the profile markdown.\n\n"
        f"His habits Orion has seen:\n{habits_text or '(none yet)'}\n\n"
        f"Recent conversations with Orion:\n{recent_convos or '(none)'}\n\n"
        f"Current profile:\n{old_profile or '(none yet)'}")


class Knowledge:
    """Ties it together for Orion: recall for each question, the profile, the ears, phrasing and habits."""

    def __init__(self, vault, ask=None, convos=None):
        self.vault, self.ask, self.convos = vault, ask, convos
        self.index = VaultIndex(vault.root) if vault else None
        self.phrases = Phrases()
        self.habits = Habits()
        self._names = []
        self.building = False

    def start(self):
        threading.Thread(target=self._loop, daemon=True).start()

    def _loop(self):
        last_names = 0
        while True:
            try:
                if self.index:
                    t = time.time()
                    n = self.index.refresh()
                    if n:
                        _log(f"vault indexed: {n} notes changed, {len(self.index.files)} notes, {time.time() - t:.1f} s")
                    if time.time() - last_names > 1800:
                        self._names = self.index.names()
                        last_names = time.time()
                lt = time.localtime()
                if lt.tm_hour == 3 and lt.tm_min < 10:   # the profile is rebuilt every night
                    self.rebuild_profile()
            except Exception as e:
                _log(f"loop: {e}")
            time.sleep(300)

    # for every question
    def context(self, question):
        if not KNOW or not self.vault:
            return ""
        out = ""
        prof = self.profile()
        if prof:
            out += "\nWhat you know about Yash (his profile, from his vault):\n" + prof[:PROFILE_CHARS]
        if self.index and question:
            q = re.sub(r"^\[context\].*?\[/context\]\s*", "", question, flags=re.S)
            rec = self.index.recall(q)
            if rec:
                out += ("\nFrom his notes, passages that may matter for this question (cite the note if you use one; "
                        "Read the note for more):\n" + rec)
        return out

    def profile(self):
        return (self.vault.read(PROFILE_REL) if self.vault else "").strip()

    def rebuild_profile(self, done=None):
        if self.building or not self.ask or not self.vault:
            return False
        lt = time.strftime("%Y-%m-%d")
        if getattr(self, "_built_day", None) == lt and done is None:
            return False
        self.building, self._built_day = True, lt

        def work():
            try:
                old = self.profile()
                recent = ""
                if self.convos:
                    try:
                        recent = self.convos.recent(hours=24 * 7, max_chars=4000)
                    except Exception:
                        pass
                new = (self.ask(profile_prompt(self.vault.root, self.habits.summary(), recent, old)) or "").strip()
                if new.startswith("```"):
                    new = re.sub(r"^```\w*\n|\n```$", "", new)
                if len(new) < 200 or "#" not in new:
                    _log("profile: the answer didn't look like a profile, kept the old one")
                    if done:
                        done(False)
                    return
                if old:
                    hist = os.path.join(CACHE, "profile")
                    os.makedirs(hist, exist_ok=True)
                    with open(os.path.join(hist, time.strftime("%Y%m%d-%H%M") + ".md"), "w", encoding="utf-8") as f:
                        f.write(old)
                self.vault._write(PROFILE_REL, new + f"\n\n<!-- Orion updates this every night. Lines ending in (Yash) are yours and stay. "
                                                     f"Last update {time.strftime('%b %d %H:%M')} -->\n", "w")
                _log(f"profile updated ({len(new)} characters)")
                if done:
                    done(True)
            except Exception as e:
                _log(f"profile: {e}")
                if done:
                    done(False)
            finally:
                self.building = False
        threading.Thread(target=work, daemon=True).start()
        return True

    # for the ears
    def vocab(self):
        """Names from the profile's 'Words and names' line plus the vault's most important names."""
        out = []
        prof = self.profile()
        m = re.search(r"## Words and names\s*\n(.+?)(?:\n#|\Z)", prof, flags=re.S)
        if m:
            out += [w.strip(" -*") for w in re.split(r"[,\n]", m.group(1)) if 1 < len(w.strip(" -*")) <= 30]
        out += self._names
        seen, res = set(), []
        for w in out:
            if w.lower() not in seen:
                seen.add(w.lower())
                res.append(w)
        return res[:40]


def route_know(t):
    if re.fullmatch(r"(?:update|refresh|rebuild) (?:what you know about me|my profile|your profile of me)", t):
        return ("know_rebuild", None)
    if re.fullmatch(r"what do you know about me|who am i|tell me what you know about me|what's my profile", t):
        return ("know_me", None)
    if re.fullmatch(r"(?:what are|tell me) my (?:habits|routines|patterns)|what do i usually do", t):
        return ("know_habits", None)
    m = re.fullmatch(r"(?:you )?(?:misheard|heard) (.+?) (?:it'?s|it is|i said|should be|means?) (.+)", t) or \
        re.fullmatch(r"(?:when i say|i said) (.+?) (?:not|you heard|you wrote) (.+)", t)
    if m:   # "you heard and vey, it's anvay" / "i said anvay not and vey"
        a, b = m.group(1).strip(), m.group(2).strip()
        heard, right = (a, b) if t.startswith(("you", "misheard", "heard")) else (b, a)
        if sounds_alike(heard, right):   # otherwise it's a correction of what Orion did, not of what it heard
            return ("know_fix", (heard, right))
    if re.fullmatch(r"(?:stop suggesting|don'?t suggest|stop offering) (?:that|this|it)(?: anymore)?", t):
        return ("habit_off", None)
    m = re.fullmatch(r"forget (?:that|the) (?:shortcut|phrase) (.+)", t)
    if m:
        return ("phrase_forget", m.group(1))
    return None
