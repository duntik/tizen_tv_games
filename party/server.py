#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Party Hub - one small server for TV party games on the home LAN.

Python 3 standard library only:

    python3 server.py --port 8787

It does two independent things, and knows nothing about any particular game:

1. RELAY. Phones become controllers for a game shown on the TV. The hub knows
   rooms, one host (the TV app) and players (phones), and relays JSON:

       host  -> hub -> phone   declarative "views"  (what the phone must show)
       phone -> hub -> host    events               (what the player did)

   Transport: plain HTTP, Server-Sent Events down, POST up.

2. CONTENT PACKS. Every *.py file in packs/ describes a data set (NAME,
   TTL_HOURS, build(ctx)). The hub builds them in the background, caches the
   result in data/<name>.json and serves it at /packs/<name>.json, so games
   load fresh data instead of having it hard-coded.

    python3 server.py --build-pack <name> [--out file.json]   # test one pack

See README.md for the full protocol and the pack-author contract.

LAN only. There is no authentication of people, only of roles inside a room
(host token / player key). Do not expose this port to the internet.
"""

import argparse
import email.utils
import gzip
import hashlib
import hmac
import importlib.util
import json
import math
import os
import queue
import re
import secrets
import select
import signal
import socket
import sys
import threading
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

VERSION = "1.5.0"

# ----------------------------------------------------------------------------
# Limits (overridable from the command line where it matters)
# ----------------------------------------------------------------------------

# Room code alphabet. No 0/O/1/I, and every letter has an identical-looking
# Cyrillic twin (А С Е Н К М Р Т Х), so a code can be typed on a Russian
# keyboard without switching layout: the hub and the phone page fold the
# Cyrillic letters to Latin.
CODE_ALPHABET = "ACEHKMPTX2345679"
CODE_LEN = 4
CYR_FOLD = {
    "А": "A", "С": "C", "Е": "E", "Н": "H", "К": "K",
    "М": "M", "Р": "P", "Т": "T", "Х": "X",
}

MAX_ROOMS = 200            # rooms in total
MAX_PLAYERS = 30           # players per room
ROOM_TTL = 2 * 60 * 60     # seconds of inactivity before a room is dropped
MAX_BODY = 64 * 1024       # bytes, any POST body ...
MAX_SEND_BODY = 160 * 1024 # ... except POST .../send, where a view may carry a drawing
MAX_VIEW = 16 * 1024       # bytes, one serialized view
MAX_VALUE = 2 * 1024       # bytes, one serialized event value
MAX_NAME = 16              # characters in a player name
MAX_TITLE = 40
EVENT_LOG = 500            # events kept per room for host replay after a reconnect
PING_EVERY = 10.0          # seconds between keep-alives on an SSE stream
SEND_TIMEOUT = 20.0        # seconds a stalled SSE write may block before we drop it
TIMER_GRACE_MS = 1000      # an answer may arrive this late after view.timer ran out
EVENT_TYPES = ("answer", "press", "submit", "action", "draw", "aim")

# Aiming (view type "aim", since hub 1.4.0 / party 1.8.0). A phone sends where its crosshair is, up to ~60 times
# a second: {x, y, ...} with x, y numbers. An aim event is relayed to the host at once as {"t": "aim"} and is
# nothing else: no seq, no log, no replay, no "done", no state-file write. Only the latest position matters, so a
# lost one is simply replaced by the next. Shots are ordinary "action" events.
MAX_AIM_VALUE = 256           # bytes, one aim position

# Stories (since hub 1.5.0 / party 1.9.0). The TV keeps a finished piece of work (a story of «Одно слово») on the
# hub so the players can open it later on their phones: POST /api/rooms/CODE/story with the host token stores a
# JSON object and returns a short id; GET /api/stories/ID gives it back, GET /story/ID is the page that shows it
# (phone/story.html). The hub never looks inside beyond the size. Kept in a file next to the state file.
MAX_STORY = 24 * 1024          # bytes, one serialized story
MAX_STORIES = 100              # stories kept in total (the oldest go first)
MAX_ROOM_STORIES = 30          # stories one room may create
STORY_TTL = 90 * 24 * 60 * 60  # seconds a story is kept
STORY_ALPHABET = "abcdefghkmnpqrstuvwxyz23456789"
STORY_ID_RE = re.compile(r"^[a-z0-9]{4,16}$")

# Drawing (view type "draw", since 1.2.0). Phones send batches of stroke ops;
# the hub keeps the drawing of each player's current draw view (so a reloaded
# phone or TV gets it back) and relays every batch to the host at once.
MAX_DRAW_VALUE = 16 * 1024    # bytes, one batch of drawing ops
MAX_SKETCH_POINTS = 12000     # points in one drawing (a view may set a lower max_points)
DEFAULT_SKETCH_POINTS = 6000
MAX_SKETCH_STROKES = 2000
MAX_DRAWING = 96 * 1024       # bytes, a finished drawing attached to a view ("drawing" field)
DRAW_GRACE_MS = 3000          # draw ops / the final submit may arrive this late after the timer
SKETCH_SAVE_EVERY = 5         # seconds: drawing-only changes are written to the state file this often
_COORD = r"[0-9A-F][0-9A-Za-z_-]"           # one coordinate, 0..1023, two base64url digits
PTS_RE = re.compile(r"^(?:%s%s)*$" % (_COORD, _COORD))
COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")

MAX_PACK_BYTES = 20 * 1024 * 1024   # one built pack, serialized
PACK_BUILD_BUDGET = 15 * 60         # seconds one build may spend on the network
PACK_NAME_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,39}$")

BOOT = secrets.token_hex(4)   # changes on every start; lets clients notice a restart
STARTED = time.time()


def now_ms():
    return int(time.time() * 1000)


def fold_code(raw):
    return "".join(CYR_FOLD.get(ch, ch) for ch in str(raw or "").strip().upper())


def clean_text(raw, limit):
    """One line of printable text, trimmed to `limit` characters."""
    if not isinstance(raw, str):
        return ""
    s = "".join(ch if ch.isprintable() else " " for ch in raw)
    s = " ".join(s.split())
    return s[:limit].strip()


def same(a, b):
    if not isinstance(a, str) or not isinstance(b, str):
        return False
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


def write_atomic(path, data):
    tmp = path + ".tmp"
    with open(tmp, "wb") as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


def say(msg):
    sys.stderr.write("party: %s\n" % msg)
    sys.stderr.flush()


# ============================================================================
# Part 1. Relay: rooms, host, players
# ============================================================================

_CLOSE = object()   # sentinel: finish the SSE response after flushing


class Conn(object):
    """One open SSE response. Other threads put messages; the handler thread writes."""

    def __init__(self):
        self.q = queue.Queue(maxsize=2000)

    def put(self, msg):
        try:
            self.q.put_nowait(msg)
        except queue.Full:
            pass

    def close(self, last=None):
        if last is not None:
            self.put(last)
        self.put(_CLOSE)


class Player(object):
    def __init__(self, pid, key, name):
        self.id = pid
        self.key = key
        self.name = name
        self.view = None        # last view the host sent to this player
        self.done = None        # {view_id,type,value,at} for the current view
        self.seen = False       # has ever opened a stream (i.e. the host knows them)
        self.conn = None        # current Conn or None
        self.cids = deque(maxlen=30)   # recent client event ids (retry de-dup)
        self.sketch = None      # drawing of the last draw view: {view_id, strokes, rev, points}

    @property
    def online(self):
        return self.conn is not None

    def public(self):
        return {
            "id": self.id,
            "name": self.name,
            "online": self.online,
            "view_id": self.view.get("id") if self.view else None,
            "done": self.done,
        }


LANGS = ("en", "ru")
DEFAULT_LANG = "ru"            # rooms of 1.2 clients (no "lang") are Russian, as before


def clean_lang(v, default=None):
    v = v.strip().lower() if isinstance(v, str) else ""
    return v if v in LANGS else default


class Room(object):
    def __init__(self, code, token, game, title, lang=DEFAULT_LANG):
        self.code = code
        self.token = token
        self.game = game
        self.title = title
        self.lang = lang        # 'en' | 'ru': language of the phones' own text (1.3.0)
        self.created = time.time()
        self.active = time.time()
        self.players = {}       # id -> Player, insertion ordered
        self.host = None        # current host Conn or None
        self.seq = 0            # id of the last event relayed to the host
        self.log = deque(maxlen=EVENT_LOG)

    def touch(self):
        self.active = time.time()

    def info(self):
        return {"code": self.code, "game": self.game, "title": self.title, "lang": self.lang}

    def set_lang(self, v):
        """The TV switched language and reconnects with ?lang=: follow it. True when it changed."""
        v = clean_lang(v)
        if v is None or v == self.lang:
            return False
        self.lang = v
        return True

    def to_host(self, msg):
        if self.host is not None:
            self.host.put(msg)

    def roster(self):
        return [p.public() for p in self.players.values() if p.seen]


def stories_path_for(state_path):
    """party-state.json -> party-state.stories.json (None: stories live in memory only)"""
    if not state_path:
        return None
    base, ext = os.path.splitext(state_path)
    return base + ".stories" + (ext or ".json")


class Hub(object):
    def __init__(self, state_path=None):
        self.lock = threading.RLock()
        self.rooms = {}
        self.state_path = state_path
        self.dirty = False
        self.sketch_dirty = False   # only drawings changed: saved every SKETCH_SAVE_EVERY s
        self.stopping = False
        self.stories = {}           # id -> {"id", "room", "token", "at", "story"}
        self.stories_lock = threading.Lock()   # one writer of the stories file at a time
        self.stories_path = stories_path_for(state_path)
        if state_path:
            self._load()
            self._load_stories()

    # -- persistence ---------------------------------------------------------
    # Rooms, tokens, players and their current views survive a restart, so a
    # crash or a reboot of the home server does not end the party.

    def _snapshot(self):
        with self.lock:
            rooms = []
            for r in self.rooms.values():
                rooms.append({
                    "code": r.code, "token": r.token, "game": r.game,
                    "title": r.title, "lang": r.lang, "created": r.created, "active": r.active,
                    "players": [{
                        "id": p.id, "key": p.key, "name": p.name,
                        "view": p.view, "done": p.done, "seen": p.seen,
                        "sketch": p.sketch,
                    } for p in r.players.values()],
                })
            self.dirty = False
            self.sketch_dirty = False
            return {"version": 1, "saved": time.time(), "rooms": rooms}

    def save(self):
        if not self.state_path:
            return
        snap = self._snapshot()
        try:
            write_atomic(self.state_path, json.dumps(snap, ensure_ascii=False).encode("utf-8"))
        except OSError as e:
            say("cannot save state: %s" % e)

    def _load(self):
        try:
            with open(self.state_path, "r", encoding="utf-8") as f:
                snap = json.load(f)
        except (OSError, ValueError):
            return
        cutoff = time.time() - ROOM_TTL
        try:
            for rd in snap.get("rooms", []):
                if rd.get("active", 0) < cutoff:
                    continue
                r = Room(rd["code"], rd["token"], rd.get("game", ""), rd.get("title", ""),
                         clean_lang(rd.get("lang"), DEFAULT_LANG))
                r.created = rd.get("created", time.time())
                r.active = rd.get("active", time.time())
                for pd in rd.get("players", []):
                    p = Player(pd["id"], pd["key"], pd.get("name", ""))
                    p.view = pd.get("view")
                    p.done = pd.get("done")
                    p.seen = bool(pd.get("seen"))
                    sk = pd.get("sketch")
                    p.sketch = sk if isinstance(sk, dict) and isinstance(sk.get("strokes"), list) else None
                    r.players[p.id] = p
                self.rooms[r.code] = r
        except (KeyError, TypeError, AttributeError):
            self.rooms = {}

    # -- stories (1.5.0) -------------------------------------------------------

    def _load_stories(self):
        try:
            with open(self.stories_path, "r", encoding="utf-8") as f:
                data = json.load(f)
            cutoff = time.time() - STORY_TTL
            for st in data.get("stories", []):
                if isinstance(st, dict) and STORY_ID_RE.match(str(st.get("id", ""))) and \
                        isinstance(st.get("story"), dict) and st.get("at", 0) / 1000.0 >= cutoff:
                    self.stories[st["id"]] = st
        except (OSError, ValueError, TypeError, AttributeError):
            pass

    def save_stories(self):
        if not self.stories_path:
            return
        with self.stories_lock:
            with self.lock:
                data = json.dumps({"version": 1, "stories": sorted(self.stories.values(), key=lambda x: x["at"])},
                                  ensure_ascii=False)
            try:
                write_atomic(self.stories_path, data.encode("utf-8"))
            except OSError as e:
                say("cannot save stories: %s" % e)

    def add_story(self, room, story, sid=None):
        """Called with the lock held. Stores (or replaces this room's own) story; returns its id."""
        cutoff = now_ms() - STORY_TTL * 1000
        for k in [k for k, v in self.stories.items() if v["at"] < cutoff]:
            del self.stories[k]
        old = self.stories.get(sid) if isinstance(sid, str) else None
        if old is not None and old.get("room") == room.code and old.get("token") == room.token:
            old["story"], old["at"] = story, now_ms()
            return old["id"]
        mine = sum(1 for v in self.stories.values() if v.get("room") == room.code and v.get("token") == room.token)
        if mine >= MAX_ROOM_STORIES:
            raise ApiError(429, "too_many", "Слишком много историй из одной комнаты")
        while len(self.stories) >= MAX_STORIES:
            del self.stories[min(self.stories.values(), key=lambda x: x["at"])["id"]]
        for _ in range(100):
            sid = "".join(secrets.choice(STORY_ALPHABET) for _ in range(6))
            if sid not in self.stories:
                break
        self.stories[sid] = {"id": sid, "room": room.code, "token": room.token, "at": now_ms(), "story": story}
        return sid

    # -- housekeeping --------------------------------------------------------

    def new_code(self):
        for _ in range(10000):
            code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LEN))
            if code not in self.rooms:
                return code
        return None

    def drop_room(self, room, reason="closed"):
        with self.lock:
            if self.rooms.get(room.code) is room:
                del self.rooms[room.code]
            for p in room.players.values():
                if p.conn is not None:
                    p.conn.close({"t": "closed", "reason": reason})
                    p.conn = None
            if room.host is not None:
                room.host.close({"t": "closed", "reason": reason})
                room.host = None
            self.dirty = True

    def expire(self):
        cutoff = time.time() - ROOM_TTL
        with self.lock:
            for r in [r for r in self.rooms.values() if r.active < cutoff]:
                self.drop_room(r, "expired")

    def make_room_for_one(self):
        """Called with the lock held when MAX_ROOMS is reached: evict the stalest
        room that has no host connected and has been idle for 10+ minutes."""
        idle = [r for r in self.rooms.values()
                if r.host is None and time.time() - r.active > 600]
        if not idle:
            return False
        self.drop_room(min(idle, key=lambda r: r.active), "expired")
        return True

    def janitor(self):
        tick = 0
        while not self.stopping:
            time.sleep(1.0)
            tick += 1
            if tick % 30 == 0:
                self.expire()
            if self.dirty or (self.sketch_dirty and tick % SKETCH_SAVE_EVERY == 0):
                self.save()


# -- drawings -----------------------------------------------------------------
# A drawing is a list of strokes {"id", "c", "w", "p"}: id = phone-chosen int,
# c = "#rrggbb" or "E" (eraser = paper colour), w = width in units of 1/1000 of
# the canvas width, p = points, each x and y as two base64url digits (0..1023,
# the canvas is 1000 units wide). Ops in one "draw" event, applied in order:
#   ["n", id, c, w, p]  new stroke      ["a", id, p]  more points of a stroke
#   ["u", id]           remove a stroke (undo)        ["x"]  clear everything


def sketch_of(p, view_id):
    """The player's drawing for this draw view (a new empty one for a new view)."""
    sk = p.sketch
    if not isinstance(sk, dict) or sk.get("view_id") != view_id:
        sk = p.sketch = {"view_id": view_id, "strokes": [], "rev": 0, "points": 0}
    return sk


def sketch_limit(view):
    try:
        n = int(view.get("max_points") or DEFAULT_SKETCH_POINTS)
    except (TypeError, ValueError):
        n = DEFAULT_SKETCH_POINTS
    return max(100, min(MAX_SKETCH_POINTS, n))


def apply_draw(sk, value, limit):
    """Validate a batch of ops completely, then apply it (all or nothing)."""
    ops = value.get("ops") if isinstance(value, dict) else None
    if not isinstance(ops, list) or not ops or len(ops) > 400:
        raise ApiError(400, "bad_draw", "Неверные данные рисунка")
    ids = dict((st["id"], len(st["p"]) // 4) for st in sk["strokes"])
    points, strokes = sk["points"], len(sk["strokes"])

    def good_id(v):
        return isinstance(v, int) and not isinstance(v, bool) and 0 <= v < 10 ** 7

    def good_pts(v):
        return isinstance(v, str) and len(v) % 4 == 0 and PTS_RE.match(v) is not None

    for op in ops:
        kind = op[0] if isinstance(op, list) and op else None
        if kind == "n" and len(op) == 5:
            _, sid, c, w, pts = op
            if not good_id(sid) or sid in ids or not good_pts(pts) or \
                    not (c == "E" or (isinstance(c, str) and COLOR_RE.match(c))) or \
                    not isinstance(w, int) or isinstance(w, bool) or not 1 <= w <= 250:
                raise ApiError(400, "bad_draw", "Неверные данные рисунка")
            ids[sid] = len(pts) // 4
            points += len(pts) // 4
            strokes += 1
        elif kind == "a" and len(op) == 3:
            if not good_id(op[1]) or op[1] not in ids or not good_pts(op[2]):
                raise ApiError(400, "bad_draw", "Неверные данные рисунка")
            points += len(op[2]) // 4
        elif kind == "u" and len(op) == 2:
            if not good_id(op[1]):
                raise ApiError(400, "bad_draw", "Неверные данные рисунка")
            if op[1] in ids:
                points -= ids.pop(op[1])
                strokes -= 1
        elif kind == "x" and len(op) == 1:
            ids, points, strokes = {}, 0, 0
        else:
            raise ApiError(400, "bad_draw", "Неверные данные рисунка")
        if points > limit or strokes > MAX_SKETCH_STROKES:
            raise ApiError(413, "too_large", "Холст заполнен")
    # everything is valid: apply
    lst = sk["strokes"]
    for op in ops:
        kind = op[0]
        if kind == "n":
            lst.append({"id": op[1], "c": op[2], "w": op[3], "p": op[4]})
        elif kind == "a":
            for st in reversed(lst):
                if st["id"] == op[1]:
                    st["p"] += op[2]
                    break
        elif kind == "u":
            lst[:] = [st for st in lst if st["id"] != op[1]]
        else:
            del lst[:]
    sk["points"] = points
    sk["rev"] += 1
    return sk["rev"]


def drawing_size_ok(payload):
    """A view may carry a finished drawing in "drawing"; it has its own size cap."""
    rest = dict((k, v) for k, v in payload.items() if k != "drawing")
    if len(json.dumps(rest, ensure_ascii=False).encode("utf-8")) > MAX_VIEW:
        return False
    d = payload.get("drawing")
    if d is not None and len(json.dumps(d, ensure_ascii=False).encode("utf-8")) > MAX_DRAWING:
        return False
    return True


# ============================================================================
# Part 2. Content packs
# ============================================================================

class PackError(Exception):
    pass


class Fetcher(object):
    """Polite HTTP for pack authors: User-Agent, timeout, per-host rate limit,
    retries with backoff on 429/5xx/network errors, honouring Retry-After."""

    def __init__(self, user_agent, interval=1.0, timeout=60.0, retries=4,
                 backoff=2.0, max_wait=120.0,
                 sparql_url="https://query.wikidata.org/sparql",
                 wiki_api_url="https://{lang}.wikipedia.org/w/api.php",
                 commons_api_url="https://commons.wikimedia.org/w/api.php"):
        self.user_agent = user_agent
        self.interval = interval
        self.timeout = timeout
        self.retries = retries
        self.backoff = backoff
        self.max_wait = max_wait
        self.sparql_url = sparql_url
        self.wiki_api_url = wiki_api_url
        self.commons_api_url = commons_api_url
        self._next = {}
        self._lock = threading.Lock()

    def _wait_turn(self, host):
        with self._lock:
            now = time.time()
            at = max(now, self._next.get(host, 0.0))
            self._next[host] = at + self.interval
        if at > now:
            time.sleep(at - now)

    @staticmethod
    def _retry_after(headers):
        raw = headers.get("Retry-After") if headers is not None else None
        if not raw:
            return None
        try:
            return max(0.0, float(raw))
        except ValueError:
            pass
        try:
            when = email.utils.parsedate_to_datetime(raw)
            return max(0.0, when.timestamp() - time.time())
        except (TypeError, ValueError):
            return None

    def fetch_json(self, url, params=None, form=None, headers=None, deadline=None, log=None):
        if params:
            url += ("&" if "?" in url else "?") + urllib.parse.urlencode(params)
        host = urlparse(url).netloc
        body = urllib.parse.urlencode(form).encode("utf-8") if form is not None else None
        hdrs = {"User-Agent": self.user_agent, "Accept": "application/json",
                "Accept-Encoding": "gzip"}
        if body is not None:
            hdrs["Content-Type"] = "application/x-www-form-urlencoded; charset=utf-8"
        hdrs.update(headers or {})
        last = "no attempt made"
        for attempt in range(1, self.retries + 1):
            if deadline is not None and time.time() > deadline:
                raise PackError("build time budget exhausted (%s)" % last)
            self._wait_turn(host)
            wait = None
            try:
                req = urllib.request.Request(url, data=body, headers=hdrs)
                with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                    raw = resp.read()
                    if (resp.headers.get("Content-Encoding") or "").lower() == "gzip":
                        raw = gzip.decompress(raw)
                try:
                    return json.loads(raw.decode("utf-8"))
                except (ValueError, UnicodeDecodeError) as e:
                    last = "malformed JSON from %s: %s" % (host, e)
            except urllib.error.HTTPError as e:
                last = "HTTP %d from %s" % (e.code, host)
                if e.code != 429 and e.code < 500:
                    try:
                        detail = e.read(300).decode("utf-8", "replace").strip()
                    except Exception:
                        detail = ""
                    raise PackError(last + (": " + detail if detail else ""))
                wait = self._retry_after(e.headers)
            except (urllib.error.URLError, socket.timeout, TimeoutError, ConnectionError, OSError) as e:
                reason = getattr(e, "reason", e)
                last = "network error talking to %s: %s" % (host, reason)
            except Exception as e:   # e.g. broken gzip, http.client.IncompleteRead
                last = "bad response from %s: %s" % (host, e)
            if attempt == self.retries:
                break
            if wait is None:
                wait = self.backoff * (2 ** (attempt - 1))
            wait = min(wait, self.max_wait)
            if log:
                log("%s; retry %d/%d in %.1fs" % (last, attempt, self.retries - 1, wait))
            time.sleep(wait)
        raise PackError("%s (gave up after %d attempts)" % (last, self.retries))


def flatten_sparql(doc):
    """SPARQL JSON results -> list of {var: plain value}.
    Numbers and booleans become Python numbers/bools; a Wikidata entity URI
    becomes its id ("Q159"); other URIs and strings stay strings. Unbound
    (OPTIONAL) variables are simply absent from the row."""
    try:
        bindings = doc["results"]["bindings"]
    except (KeyError, TypeError):
        raise PackError("unexpected SPARQL response (no results.bindings)")
    rows = []
    for b in bindings:
        row = {}
        for var, cell in b.items():
            val = cell.get("value")
            kind = cell.get("type")
            dt = cell.get("datatype", "")
            if kind == "uri":
                m = re.match(r"^https?://www\.wikidata\.org/entity/([QPL]\d+)$", val or "")
                if m:
                    val = m.group(1)
            elif dt.endswith(("#integer", "#int", "#long", "#nonNegativeInteger", "#positiveInteger")):
                try:
                    val = int(val)
                except (TypeError, ValueError):
                    pass
            elif dt.endswith(("#decimal", "#double", "#float")):
                try:
                    f = float(val)
                    val = int(f) if f.is_integer() and "e" not in str(val).lower() and "." not in str(val) else f
                except (TypeError, ValueError):
                    pass
            elif dt.endswith("#boolean"):
                val = (val == "true")
            row[var] = val
        rows.append(row)
    return rows


class PackContext(object):
    """What build(ctx) receives. Pack authors never write HTTP code."""

    def __init__(self, name, fetcher, previous=None, log=None):
        self.name = name
        self.previous = previous            # last good data of this pack, or None
        self._fetcher = fetcher
        self._log = log
        self._deadline = time.time() + PACK_BUILD_BUDGET
        self.requests = 0

    def log(self, msg):
        line = "[pack %s] %s" % (self.name, msg)
        if self._log:
            self._log(line)
        else:
            say(line)

    def get_json(self, url, params=None, headers=None):
        """GET a URL and return parsed JSON."""
        self.requests += 1
        return self._fetcher.fetch_json(url, params=params, headers=headers,
                                        deadline=self._deadline, log=self.log)

    def sparql(self, query):
        """Run a query on the Wikidata Query Service; returns a list of row dicts."""
        self.requests += 1
        doc = self._fetcher.fetch_json(
            self._fetcher.sparql_url, form={"query": query, "format": "json"},
            headers={"Accept": "application/sparql-results+json"},
            deadline=self._deadline, log=self.log)
        return flatten_sparql(doc)

    def wiki_api(self, lang, params):
        """MediaWiki Action API of <lang>.wikipedia.org; returns parsed JSON."""
        p = {"format": "json", "formatversion": "2"}
        p.update(params or {})
        return self.get_json(self._fetcher.wiki_api_url.format(lang=lang), params=p)

    def commons_api(self, params):
        """MediaWiki Action API of commons.wikimedia.org; returns parsed JSON."""
        p = {"format": "json", "formatversion": "2"}
        p.update(params or {})
        return self.get_json(self._fetcher.commons_api_url, params=p)


def count_items(data):
    if isinstance(data, dict) and isinstance(data.get("items"), list):
        return len(data["items"])
    if isinstance(data, (list, dict)):
        return len(data)
    return None


def run_build(module, ctx):
    """Build + validate. Returns (bytes, data, problems). Raises PackError when
    the result must not be used."""
    data = module.build(ctx)
    if data is None:
        raise PackError("build() returned None")
    try:
        raw = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    except (TypeError, ValueError) as e:
        raise PackError("build() result is not JSON-serialisable: %s" % e)
    if len(raw) > MAX_PACK_BYTES:
        raise PackError("pack is too big: %d bytes (limit %d)" % (len(raw), MAX_PACK_BYTES))
    problems = []
    validate = getattr(module, "validate", None)
    if callable(validate):
        got = validate(data)
        problems = [str(x) for x in (got or [])]
    limit = getattr(module, "MAX_PROBLEMS", 0)
    if len(problems) > limit:
        err = PackError("validation failed: %d problem(s), allowed %d" % (len(problems), limit))
        err.problems = problems
        raise err
    return raw, data, problems


def load_pack_file(path):
    """Import one packs/*.py file. Returns (module, error_text)."""
    modname = "party_pack_" + re.sub(r"\W", "_", os.path.basename(path)[:-3])
    try:
        spec = importlib.util.spec_from_file_location(modname, path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
    except Exception as e:
        return None, "cannot import: %s: %s" % (type(e).__name__, e)
    name = getattr(module, "NAME", None)
    if not isinstance(name, str) or not PACK_NAME_RE.match(name):
        return None, "NAME must match %s" % PACK_NAME_RE.pattern
    if not callable(getattr(module, "build", None)):
        return None, "build(ctx) is missing"
    ttl = getattr(module, "TTL_HOURS", 24)
    if not isinstance(ttl, (int, float)) or ttl <= 0:
        return None, "TTL_HOURS must be a positive number"
    return module, None


class Packs(object):
    def __init__(self, packs_dir, data_dir, fetcher, rebuild_interval=60.0):
        self.packs_dir = packs_dir
        self.data_dir = data_dir
        self.fetcher = fetcher
        self.rebuild_interval = rebuild_interval
        self.lock = threading.RLock()
        self.modules = {}       # name -> module
        self.files = {}         # path -> (mtime, name or None)
        self.load_errors = {}   # filename -> error
        self.cache = {}         # name -> {"raw","gz","etag"}
        self.meta = {}          # name -> metadata dict (persisted)
        self.building = None
        self.requested = []     # names queued by POST /packs/<name>/rebuild
        self.last_request = {}  # name -> time of the last accepted manual rebuild
        self.fails = {}         # name -> consecutive failures (for backoff)
        self.stopping = False
        self.wake = threading.Event()
        try:
            os.makedirs(self.data_dir, exist_ok=True)
        except OSError as e:
            say("cannot create %s: %s" % (self.data_dir, e))
        self._load_cache()
        self.scan()

    # -- disk ----------------------------------------------------------------

    def _paths(self, name):
        return (os.path.join(self.data_dir, name + ".json"),
                os.path.join(self.data_dir, name + ".meta.json"))

    def _remember(self, name, raw):
        self.cache[name] = {
            "raw": raw,
            "gz": gzip.compress(raw, 6),
            "etag": '"%s"' % hashlib.sha1(raw).hexdigest()[:20],
        }

    def _load_cache(self):
        try:
            names = sorted(os.listdir(self.data_dir))
        except OSError:
            return
        for fn in names:
            if not fn.endswith(".json") or fn.endswith(".meta.json"):
                continue
            name = fn[:-5]
            if not PACK_NAME_RE.match(name):
                continue
            data_path, meta_path = self._paths(name)
            try:
                with open(data_path, "rb") as f:
                    raw = f.read()
                json.loads(raw.decode("utf-8"))        # refuse a corrupt cache file
            except (OSError, ValueError, UnicodeDecodeError) as e:
                say("ignoring unreadable cache %s: %s" % (fn, e))
                continue
            self._remember(name, raw)
            meta = {}
            try:
                with open(meta_path, "r", encoding="utf-8") as f:
                    meta = json.load(f)
            except (OSError, ValueError):
                pass
            if not isinstance(meta, dict):
                meta = {}
            meta.setdefault("built_at", os.path.getmtime(data_path))
            meta.setdefault("bytes", len(raw))
            self.meta[name] = meta

    def _save_meta(self, name):
        try:
            write_atomic(self._paths(name)[1],
                         json.dumps(self.meta.get(name, {}), ensure_ascii=False, indent=1).encode("utf-8"))
        except OSError as e:
            say("cannot save pack metadata: %s" % e)

    # -- discovery -----------------------------------------------------------

    def scan(self):
        """(Re)import packs/*.py whose file changed. Cheap enough to call often."""
        try:
            found = sorted(fn for fn in os.listdir(self.packs_dir)
                           if fn.endswith(".py") and not fn.startswith(("_", ".")))
        except OSError:
            found = []
        with self.lock:
            seen = set()
            for fn in found:
                path = os.path.join(self.packs_dir, fn)
                seen.add(path)
                try:
                    mtime = os.path.getmtime(path)
                except OSError:
                    continue
                if path in self.files and self.files[path][0] == mtime:
                    continue
                old = self.files.get(path, (None, None))[1]
                module, err = load_pack_file(path)
                if old and self.modules.get(old) is not None and (module is None or module.NAME != old):
                    self.modules.pop(old, None)
                if module is None:
                    self.load_errors[fn] = err
                    self.files[path] = (mtime, None)
                    say("pack file %s: %s" % (fn, err))
                    continue
                other = [p for p, (_, n) in self.files.items() if n == module.NAME and p != path]
                if other:
                    self.load_errors[fn] = "NAME %r is already used by %s" % (
                        module.NAME, os.path.basename(other[0]))
                    self.files[path] = (mtime, None)
                    continue
                self.load_errors.pop(fn, None)
                self.modules[module.NAME] = module
                self.files[path] = (mtime, module.NAME)
                if old is not None or path in self.files:
                    self.fails.pop(module.NAME, None)    # an edited pack gets a fresh try
            for path in [p for p in self.files if p not in seen]:
                _, name = self.files.pop(path)
                self.load_errors.pop(os.path.basename(path), None)
                if name:
                    self.modules.pop(name, None)

    # -- building ------------------------------------------------------------

    def ttl(self, name):
        m = self.modules.get(name)
        return float(getattr(m, "TTL_HOURS", 24)) * 3600.0 if m else None

    def due(self, name, now=None):
        now = now or time.time()
        meta = self.meta.get(name, {})
        fails = self.fails.get(name, 0)
        if fails:
            # after a failure wait 5 min, 10, 20 ... up to 6 h before trying again
            pause = min(300.0 * (2 ** (fails - 1)), 6 * 3600.0)
            if now < meta.get("last_attempt", 0) + pause:
                return False
        if name not in self.cache:
            return True
        return now >= meta.get("built_at", 0) + self.ttl(name)

    def build(self, name):
        with self.lock:
            module = self.modules.get(name)
            if module is None:
                return False
            self.building = name
            previous = None
            if name in self.cache:
                try:
                    previous = json.loads(self.cache[name]["raw"].decode("utf-8"))
                except ValueError:
                    previous = None
        started = time.time()
        ctx = PackContext(name, self.fetcher, previous)
        ok, error, problems, raw, data = False, None, [], None, None
        try:
            raw, data, problems = run_build(module, ctx)
            ok = True
        except PackError as e:
            error = str(e)
            problems = getattr(e, "problems", [])
        except Exception as e:
            error = "%s: %s" % (type(e).__name__, e)
            say("pack %s crashed:\n%s" % (name, traceback.format_exc()))
        took = round(time.time() - started, 2)
        with self.lock:
            meta = dict(self.meta.get(name, {}))
            meta["last_attempt"] = started
            meta["last_seconds"] = took
            if ok:
                try:
                    write_atomic(self._paths(name)[0], raw)
                except OSError as e:
                    ok, error = False, "cannot write cache: %s" % e
            if ok:
                self._remember(name, raw)
                meta.update({"built_at": time.time(), "count": count_items(data),
                             "bytes": len(raw), "build_seconds": took,
                             "last_error": None, "problems": problems[:50]})
                self.fails.pop(name, None)
                say("pack %s built: %s items, %d bytes, %.1fs"
                    % (name, meta["count"], len(raw), took))
            else:
                # the good copy on disk and in memory is left untouched
                meta.update({"last_error": error, "last_error_at": time.time(),
                             "problems": problems[:50]})
                self.fails[name] = self.fails.get(name, 0) + 1
                say("pack %s FAILED (%s)%s" % (
                    name, error, "; keeping the cached copy" if name in self.cache else ""))
            self.meta[name] = meta
            self.building = None
            self._save_meta(name)
        return ok

    def request_rebuild(self, name):
        """Returns (status, payload) for POST /packs/<name>/rebuild."""
        self.scan()
        with self.lock:
            if name not in self.modules:
                return 404, {"ok": False, "error": "no_pack",
                             "message": "Нет такого набора данных: в packs/ нет файла с NAME = %r" % name}
            now = time.time()
            wait = self.last_request.get(name, 0) + self.rebuild_interval - now
            if wait > 0:
                return 429, {"ok": False, "error": "too_often", "retry_after": int(wait) + 1,
                             "message": "Слишком часто. Повтори через %d с" % (int(wait) + 1)}
            self.last_request[name] = now
            if name not in self.requested and self.building != name:
                self.requested.append(name)
            self.wake.set()
            return 202, {"ok": True, "queued": True, "name": name}

    def loop(self):
        """Background thread: build what is missing or expired, one at a time."""
        last_scan = 0.0
        while not self.stopping:
            if time.time() - last_scan > 30:
                self.scan()
                last_scan = time.time()
            with self.lock:
                name = self.requested.pop(0) if self.requested else None
                if name is None:
                    for cand in sorted(self.modules):
                        if self.due(cand):
                            name = cand
                            break
            if name is not None:
                self.build(name)
                continue
            self.wake.wait(5.0)
            self.wake.clear()

    # -- reporting -----------------------------------------------------------

    def index(self):
        now = time.time()
        with self.lock:
            out = []
            for name in sorted(set(self.modules) | set(self.cache)):
                m = self.modules.get(name)
                meta = self.meta.get(name, {})
                cached = name in self.cache
                ttl = self.ttl(name)
                built = meta.get("built_at") if cached else None
                if self.building == name:
                    status = "building"
                elif not cached:
                    status = "error" if meta.get("last_error") else "missing"
                elif m is None:
                    status = "orphan"          # cache exists, the .py file is gone
                elif meta.get("last_error"):
                    status = "stale"           # serving the old copy, last build failed
                elif built is not None and now >= built + ttl:
                    status = "expired"
                else:
                    status = "ok"
                out.append({
                    "name": name,
                    "description": getattr(m, "DESCRIPTION", "") if m else "",
                    "status": status,
                    "available": cached,
                    "url": "/packs/%s.json" % name,
                    "ttl_hours": getattr(m, "TTL_HOURS", 24) if m else None,
                    "built_at": int(built) if built else None,
                    "age_hours": round((now - built) / 3600.0, 2) if built else None,
                    "next_build_at": int(built + ttl) if built and ttl else None,
                    "count": meta.get("count") if cached else None,
                    "bytes": meta.get("bytes") if cached else None,
                    "build_seconds": meta.get("build_seconds") if cached else None,
                    "last_attempt": int(meta["last_attempt"]) if meta.get("last_attempt") else None,
                    "last_error": meta.get("last_error"),
                    "problems": meta.get("problems") or [],
                    "etag": self.cache[name]["etag"] if cached else None,
                })
            return {"ok": True, "now": int(now), "building": self.building,
                    "queued": list(self.requested), "packs": out,
                    "load_errors": dict(self.load_errors)}


def build_pack_cli(args, fetcher):
    """python3 server.py --build-pack NAME [--out file.json]"""
    name = args.build_pack
    module, errors = None, []
    try:
        files = sorted(fn for fn in os.listdir(args.packs_dir)
                       if fn.endswith(".py") and not fn.startswith(("_", ".")))
    except OSError as e:
        print("Cannot read %s: %s" % (args.packs_dir, e))
        return 2
    for fn in files:
        m, err = load_pack_file(os.path.join(args.packs_dir, fn))
        if m is None:
            errors.append("%s: %s" % (fn, err))
        elif m.NAME == name or fn[:-3] == name:
            module = m
    if module is None:
        print("No pack with NAME = %r in %s" % (name, args.packs_dir))
        for e in errors:
            print("  not loaded - " + e)
        return 2
    name = module.NAME
    previous = None
    try:
        with open(os.path.join(args.data_dir, name + ".json"), "r", encoding="utf-8") as f:
            previous = json.load(f)
    except (OSError, ValueError):
        pass
    print("Building pack %r (TTL %s h) ..." % (name, getattr(module, "TTL_HOURS", 24)))
    ctx = PackContext(name, fetcher, previous, log=lambda line: print("  " + line))
    started = time.time()
    try:
        raw, data, problems = run_build(module, ctx)
    except PackError as e:
        print("FAILED: %s" % e)
        for p in getattr(e, "problems", [])[:30]:
            print("  problem: " + p)
        return 1
    except Exception:
        print("FAILED: build() raised an exception")
        traceback.print_exc()
        return 1
    took = time.time() - started
    print("OK: %s items, %d bytes, %.1f s, %d request(s)"
          % (count_items(data), len(raw), took, ctx.requests))
    if isinstance(data, dict) and "version" in data:
        print("version: %r" % (data["version"],))
    items = data.get("items") if isinstance(data, dict) else data
    if isinstance(items, list):
        for it in items[:3]:
            print("  " + json.dumps(it, ensure_ascii=False)[:300])
    if problems:
        print("validation problems (%d, within the allowed %d):"
              % (len(problems), getattr(module, "MAX_PROBLEMS", 0)))
        for p in problems[:30]:
            print("  problem: " + p)
    else:
        print("validation: no problems" if callable(getattr(module, "validate", None))
              else "validation: the pack defines no validate()")
    if args.out:
        write_atomic(args.out, raw)
        print("written to %s" % args.out)
    else:
        print("(not saved; use --out file.json to write the result)")
    return 0


# ============================================================================
# Part 3. HTTP
# ============================================================================

HUB = None        # set in main()


class PerfLog:
    """Frame-time records the TV pages post (kit/gfx.js): POST /perf, read with GET /perf. In memory, the last 40,
    one per page session (a new post of the same session replaces its record). Nothing personal is in them."""
    MAX, BODY = 40, 16 * 1024

    def __init__(self):
        self.lock = threading.Lock()
        self.records = []

    def add(self, data):
        game = data.get("game")
        if not isinstance(game, str) or not game or len(game) > 40:
            raise ApiError(400, "bad_perf", "Нужно поле game")
        sid = data.get("sid") if isinstance(data.get("sid"), str) else ""
        rec = dict(data)
        rec["sid"], rec["received"] = sid[:20], now_ms()
        with self.lock:
            self.records = [r for r in self.records if not (sid and r.get("sid") == rec["sid"] and r.get("game") == game)]
            self.records.append(rec)
            del self.records[:-self.MAX]
            return len(self.records)

    def list(self, game=None):
        with self.lock:
            return [r for r in self.records if not game or r.get("game") == game]


PERF = PerfLog()
PACKS = None      # set in main(), None with --no-packs
VERBOSE = False
ROOT = os.path.dirname(os.path.abspath(__file__))
PHONE_DIR = os.path.join(ROOT, "phone")

MIME = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".json": "application/json; charset=utf-8",
    ".webmanifest": "application/manifest+json",
}


class ApiError(Exception):
    def __init__(self, status, code, message):
        Exception.__init__(self, message)
        self.status = status
        self.code = code
        self.message = message


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "PartyHub/" + VERSION
    timeout = 75                 # idle keep-alive connections are dropped
    # headers and body go out as separate writes: without TCP_NODELAY, Nagle + the client's delayed ACK add ~40 ms
    # to every answer on a kept-alive connection (aim positions of the "aim" view come ~30 a second)
    disable_nagle_algorithm = True

    def log_message(self, fmt, *args):
        if VERBOSE:
            sys.stderr.write("%s %s\n" % (self.address_string(), fmt % args))

    # -- low level helpers ---------------------------------------------------

    def cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers",
                         "Content-Type, Last-Event-ID, Cache-Control, If-None-Match")
        self.send_header("Access-Control-Expose-Headers", "ETag, X-Pack-Built-At")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Access-Control-Max-Age", "86400")

    def reply(self, status, obj, extra=None):
        body = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def fail(self, status, code, message):
        self.reply(status, {"ok": False, "error": code, "message": message})

    def body(self, limit=MAX_BODY):
        """POST bodies are JSON whatever the Content-Type says. Clients send
        text/plain on purpose: that is a CORS "simple request", so no preflight."""
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length > limit:
            self.close_connection = True
            raise ApiError(413, "too_large", "Слишком большое сообщение")
        raw = self.rfile.read(length) if length > 0 else b""
        if not raw:
            return {}
        try:
            data = json.loads(raw.decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            raise ApiError(400, "bad_json", "Некорректный JSON")
        if not isinstance(data, dict):
            raise ApiError(400, "bad_json", "Ожидался JSON-объект")
        return data

    def room(self, code):
        r = HUB.rooms.get(fold_code(code))
        if r is None:
            raise ApiError(404, "no_room", "Комната не найдена")
        return r

    def need_host(self, room, token):
        if not same(room.token, token):
            raise ApiError(403, "forbidden", "Неверный ключ ведущего")

    def need_player(self, room, pid, key):
        p = room.players.get(pid) if isinstance(pid, str) else None
        if p is None:
            raise ApiError(410, "gone", "Игрока нет в комнате")
        if not same(p.key, key):
            raise ApiError(403, "forbidden", "Неверный ключ игрока")
        return p

    # -- routing -------------------------------------------------------------

    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        self.route("GET")

    def do_POST(self):
        self.route("POST")

    def route(self, method):
        url = urlparse(self.path)
        parts = [p for p in url.path.split("/") if p]
        q = dict((k, v[0]) for k, v in parse_qs(url.query).items())
        try:
            if method == "GET":
                if parts[:1] == ["packs"]:
                    return self.packs_get(parts)
                if parts[:1] != ["api"]:
                    if url.path == "/health":
                        return self.health()
                    if url.path == "/perf":
                        return self.reply(200, {"ok": True, "records": PERF.list(q.get("game"))})
                    if parts[:1] == ["story"] and len(parts) <= 2:
                        return self.static("/story.html")
                    return self.static(url.path)
                if len(parts) == 3 and parts[1] == "stories":
                    return self.story_get(parts[2])
                if len(parts) == 3 and parts[1] == "rooms":
                    return self.room_info(parts[2])
                if len(parts) == 4 and parts[1] == "rooms" and parts[3] == "host":
                    return self.host_check(parts[2], q)
                if len(parts) == 5 and parts[1] == "rooms" and parts[3:] == ["host", "stream"]:
                    return self.host_stream(parts[2], q)
                if len(parts) == 4 and parts[1] == "rooms" and parts[3] == "stream":
                    return self.player_stream(parts[2], q)
                if len(parts) == 4 and parts[1] == "rooms" and parts[3] == "sketch":
                    return self.sketch_get(parts[2], q)
            else:
                # always drain the body: keep-alive stays in sync
                data = self.body(MAX_SEND_BODY if parts[-1:] == ["send"] else MAX_BODY)
                if parts == ["perf"]:
                    if len(json.dumps(data)) > PerfLog.BODY:
                        raise ApiError(413, "too_large", "Слишком большая запись")
                    return self.reply(200, {"ok": True, "n": PERF.add(data)})
                if parts == ["api", "rooms"]:
                    return self.create_room(data)
                if len(parts) == 4 and parts[:2] == ["api", "rooms"]:
                    fn = {
                        "join": self.join, "event": self.event, "leave": self.leave,
                        "send": self.send, "kick": self.kick, "close": self.close_room,
                        "story": self.story_post,
                    }.get(parts[3])
                    if fn:
                        return fn(parts[2], data)
                if len(parts) == 3 and parts[0] == "packs" and parts[2] == "rebuild":
                    return self.packs_rebuild(parts[1])
            self.fail(404, "not_found", "Нет такого адреса")
        except ApiError as e:
            self.fail(e.status, e.code, e.message)
        except (BrokenPipeError, ConnectionResetError, socket.timeout):
            self.close_connection = True

    # -- plain endpoints -----------------------------------------------------

    def health(self):
        with HUB.lock:
            rooms = len(HUB.rooms)
            players = sum(len(r.players) for r in HUB.rooms.values())
        self.reply(200, {
            "ok": True, "name": "party-hub", "version": VERSION, "boot": BOOT,
            "uptime": int(time.time() - STARTED), "rooms": rooms, "players": players,
            "packs": sorted(PACKS.cache) if PACKS else [],
            "langs": list(LANGS),
            "now": now_ms(),
        })

    def static(self, path):
        if path in ("/", "/index.html"):
            full = os.path.join(PHONE_DIR, "index.html")
        elif path == "/party.js":
            full = os.path.join(ROOT, "party.js")
        else:
            rel = os.path.normpath(path.lstrip("/"))
            if rel.startswith("phone" + os.sep):
                rel = rel[len("phone" + os.sep):]
            full = os.path.join(PHONE_DIR, rel)
            if rel.startswith("..") or os.path.isabs(rel) or \
                    not os.path.abspath(full).startswith(PHONE_DIR + os.sep):
                return self.fail(404, "not_found", "Нет такого адреса")
        ext = os.path.splitext(full)[1].lower()
        if ext not in MIME or not os.path.isfile(full):
            return self.fail(404, "not_found", "Нет такого адреса")
        with open(full, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.cors()
        self.send_header("Content-Type", MIME[ext])
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    # -- content packs -------------------------------------------------------

    def packs_get(self, parts):
        if PACKS is None:
            return self.fail(404, "packs_off", "Наборы данных отключены (--no-packs)")
        if len(parts) == 1:
            return self.reply(200, PACKS.index())
        if len(parts) != 2 or not parts[1].endswith(".json"):
            return self.fail(404, "not_found", "Нет такого адреса")
        name = parts[1][:-5]
        with PACKS.lock:
            entry = PACKS.cache.get(name)
            meta = PACKS.meta.get(name, {})
            known = name in PACKS.modules
        if entry is None:
            if known:
                msg = "Набор «%s» ещё не собран" % name
                if meta.get("last_error"):
                    msg += ": " + str(meta["last_error"])
                return self.reply(404, {"ok": False, "error": "not_built", "message": msg,
                                        "last_error": meta.get("last_error")})
            return self.fail(404, "no_pack", "Нет такого набора данных: %s" % name)
        headers = {"ETag": entry["etag"], "Cache-Control": "no-cache",
                   "X-Pack-Built-At": str(int(meta.get("built_at", 0)))}
        inm = self.headers.get("If-None-Match", "")
        if entry["etag"] in [t.strip().replace("W/", "") for t in inm.split(",")]:
            self.send_response(304)
            self.cors()
            for k, v in headers.items():
                self.send_header(k, v)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        body = entry["raw"]
        if "gzip" in (self.headers.get("Accept-Encoding") or "").lower():
            body = entry["gz"]
            headers["Content-Encoding"] = "gzip"
        self.send_response(200)
        self.cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Vary", "Accept-Encoding")
        for k, v in headers.items():
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def packs_rebuild(self, name):
        if PACKS is None:
            return self.fail(404, "packs_off", "Наборы данных отключены (--no-packs)")
        status, payload = PACKS.request_rebuild(name)
        extra = {"Retry-After": str(payload["retry_after"])} if status == 429 else None
        self.reply(status, payload, extra)

    # -- rooms ---------------------------------------------------------------

    def room_info(self, code):
        with HUB.lock:
            r = self.room(code)
            out = {"ok": True, "room": r.info(), "players": len(r.roster()),
                   "host_online": r.host is not None}
        self.reply(200, out)

    def create_room(self, data):
        game = clean_text(data.get("game"), 32)
        lang = clean_lang(data.get("lang"), DEFAULT_LANG)
        title = clean_text(data.get("title"), MAX_TITLE) or ("Game" if lang == "en" else "Игра")
        with HUB.lock:
            if len(HUB.rooms) >= MAX_ROOMS and not HUB.make_room_for_one():
                raise ApiError(503, "busy", "Слишком много комнат")
            code = HUB.new_code()
            if code is None:
                raise ApiError(503, "busy", "Слишком много комнат")
            r = Room(code, secrets.token_urlsafe(18), game, title, lang)
            HUB.rooms[code] = r
            HUB.dirty = True
        self.reply(200, {"ok": True, "code": r.code, "token": r.token,
                         "room": r.info(), "boot": BOOT, "now": now_ms()})

    def host_check(self, code, q):
        with HUB.lock:
            r = self.room(code)
            self.need_host(r, q.get("token"))
            r.touch()
            if r.set_lang(q.get("lang")):
                HUB.dirty = True
            out = {"ok": True, "room": r.info(), "players": r.roster(),
                   "boot": BOOT, "now": now_ms()}
        self.reply(200, out)

    def sketch_get(self, code, q):
        """Host: the stored drawing of one player (after a reload or a missed batch)."""
        with HUB.lock:
            r = self.room(code)
            self.need_host(r, q.get("token"))
            r.touch()
            p = r.players.get(q.get("player") or "")
            if p is None:
                raise ApiError(410, "gone", "Игрока нет в комнате")
            out = {"ok": True, "player": p.id, "sketch": p.sketch,
                   "view_id": p.view.get("id") if p.view else None, "done": p.done}
        self.reply(200, out)

    def join(self, code, data):
        with HUB.lock:
            r = self.room(code)
            r.touch()
            pid, key = data.get("id"), data.get("key")
            p = r.players.get(pid) if isinstance(pid, str) else None
            if p is not None and same(p.key, key):
                rejoined = True                       # same phone coming back
            elif data.get("rejoin"):
                raise ApiError(410, "gone", "Игрока нет в комнате")
            else:
                rejoined = False
                name = clean_text(data.get("name"), MAX_NAME)
                if not name:
                    raise ApiError(400, "bad_name", "Введи имя")
                if len(r.players) >= MAX_PLAYERS:
                    raise ApiError(409, "full", "В комнате нет мест")
                taken = set(x.name.lower() for x in r.players.values())
                base, n = name, 2
                while name.lower() in taken:
                    suffix = " %d" % n
                    name = base[:MAX_NAME - len(suffix)] + suffix
                    n += 1
                p = Player("p" + secrets.token_hex(4), secrets.token_urlsafe(18), name)
                r.players[p.id] = p
                HUB.dirty = True
            out = {"ok": True, "id": p.id, "key": p.key, "name": p.name,
                   "rejoined": rejoined, "room": r.info(), "now": now_ms()}
        self.reply(200, out)

    def leave(self, code, data):
        """The player pressed "leave": forget them completely."""
        with HUB.lock:
            r = self.room(code)
            p = self.need_player(r, data.get("id"), data.get("key"))
            self._remove_player(r, p, None)
            if p.seen:
                r.to_host({"t": "leave", "player": p.public(), "gone": True, "now": now_ms()})
        self.reply(200, {"ok": True})

    def _remove_player(self, r, p, last):
        r.players.pop(p.id, None)
        if p.conn is not None:
            p.conn.close(last)
            p.conn = None
        HUB.dirty = True

    def event(self, code, data):
        etype = data.get("type")
        if etype not in EVENT_TYPES:
            raise ApiError(400, "bad_type", "Неизвестный тип события")
        value = data.get("value")
        cap = MAX_DRAW_VALUE if etype == "draw" else (MAX_AIM_VALUE if etype == "aim" else MAX_VALUE)
        if len(json.dumps(value, ensure_ascii=False).encode("utf-8")) > cap:
            raise ApiError(413, "too_large", "Слишком длинный ответ")
        view_id = data.get("view_id")
        cid = data.get("cid")
        if etype == "aim":
            return self.aim(code, data, value, view_id)
        with HUB.lock:
            at = now_ms()       # stamped under the lock: order of `at` == order of `seq`
            r = self.room(code)
            p = self.need_player(r, data.get("id"), data.get("key"))
            r.touch()
            v = p.view or {}
            if not view_id or v.get("id") != view_id:
                raise ApiError(409, "stale", "Этот экран уже сменился")
            drawing = v.get("type") == "draw"
            if etype == "draw" and not drawing:
                raise ApiError(400, "bad_type", "Этот экран не для рисования")
            if isinstance(cid, str) and cid in p.cids:
                # a retry of something we already accepted
                return self.reply(200, {"ok": True, "at": at, "duplicate": True, "done": p.done})
            repeat = bool(v.get("repeat"))
            if p.done is not None and etype == "draw":
                raise ApiError(409, "locked", "Рисунок уже сдан")
            if p.done is not None and not repeat:
                return self.reply(200, {"ok": True, "at": p.done.get("at"),
                                        "duplicate": True, "done": p.done})
            if v.get("locked"):
                raise ApiError(409, "locked", "Сейчас отвечать нельзя")
            sent = v.get("sent") or at
            timer = v.get("timer")
            if isinstance(timer, dict) and isinstance(timer.get("seconds"), (int, float)):
                grace = DRAW_GRACE_MS if drawing else TIMER_GRACE_MS
                if at > sent + timer["seconds"] * 1000 + grace:
                    raise ApiError(409, "late", "Время вышло")
            if etype == "draw":
                # live strokes: applied to the stored drawing and relayed at once;
                # not logged for replay (a host that missed some asks GET .../sketch)
                sk = sketch_of(p, view_id)
                rev = apply_draw(sk, value, sketch_limit(v))
                if isinstance(cid, str):
                    p.cids.append(cid[:40])
                r.to_host({"t": "draw", "event": {
                    "player": p.id, "view_id": view_id, "type": "draw",
                    "value": {"ops": value["ops"], "rev": rev}, "at": at, "ms": max(0, at - sent)}})
                HUB.sketch_dirty = True
                return self.reply(200, {"ok": True, "at": at, "rev": rev, "done": None})
            done_value = value
            if drawing and etype == "submit":
                # the finished drawing: the host gets all of it, the phone a summary
                sk = sketch_of(p, view_id)
                done_value = {"strokes": len(sk["strokes"]), "points": sk["points"]}
                value = {"strokes": [dict(st) for st in sk["strokes"]], "points": sk["points"],
                         "rev": sk["rev"], "aspect": v.get("aspect", 1)}
            ev = {"player": p.id, "view_id": view_id, "type": etype, "value": value,
                  "at": at, "ms": max(0, at - sent)}
            if not repeat:
                p.done = {"view_id": view_id, "type": etype, "value": done_value, "at": at}
            if isinstance(cid, str):
                p.cids.append(cid[:40])
            r.seq += 1
            msg = {"t": "event", "seq": r.seq, "event": ev}
            r.log.append(msg)
            r.to_host(msg)
            HUB.dirty = True
            out = {"ok": True, "at": at, "done": p.done}
        self.reply(200, out)

    def aim(self, code, data, value, view_id):
        """A crosshair position from an "aim" view: checked, relayed at once, never stored."""
        if not (isinstance(value, dict) and all(
                isinstance(value.get(k), (int, float)) and not isinstance(value.get(k), bool)
                and math.isfinite(value.get(k)) and abs(value.get(k)) < 100000 for k in ("x", "y"))):
            raise ApiError(400, "bad_aim", "Нужны координаты x и y")
        with HUB.lock:
            at = now_ms()
            r = self.room(code)
            p = self.need_player(r, data.get("id"), data.get("key"))
            r.touch()
            v = p.view or {}
            if not view_id or v.get("id") != view_id:
                raise ApiError(409, "stale", "Этот экран уже сменился")
            if v.get("type") != "aim":
                raise ApiError(400, "bad_type", "Этот экран не для прицеливания")
            if v.get("locked"):
                raise ApiError(409, "locked", "Сейчас отвечать нельзя")
            r.to_host({"t": "aim", "event": {"player": p.id, "view_id": view_id, "type": "aim",
                                             "value": value, "at": at}})
        self.reply(200, {"ok": True, "at": at})

    def send(self, code, data):
        view, patch = data.get("view"), data.get("patch")
        if (view is None) == (patch is None):
            raise ApiError(400, "bad_view", "Нужно поле view или patch")
        payload = view if view is not None else patch
        if not isinstance(payload, dict):
            raise ApiError(400, "bad_view", "view должен быть объектом")
        if not drawing_size_ok(payload):
            raise ApiError(413, "too_large", "Слишком большой экран")
        if view is not None and not isinstance(view.get("type"), str):
            raise ApiError(400, "bad_view", "У view должно быть поле type")
        to = data.get("to", "all")
        with HUB.lock:
            at = now_ms()
            r = self.room(code)
            self.need_host(r, data.get("token"))
            r.touch()
            if to == "all":
                targets = list(r.players.values())
            else:
                ids = to if isinstance(to, list) else [to]
                targets = [r.players[i] for i in ids if isinstance(i, str) and i in r.players]
            view_id = None
            if view is not None:
                view_id = view.get("id")
                if not isinstance(view_id, str) or not view_id:
                    view_id = "v" + secrets.token_hex(4)
            for p in targets:
                if view is not None:
                    nv = dict(view)
                    nv["id"] = view_id
                    nv["sent"] = at
                    if p.view is None or p.view.get("id") != view_id:
                        p.done = None           # a new screen: the player may act again
                    else:
                        nv["sent"] = p.view.get("sent", at)   # same id = update in place
                    p.view = nv
                else:
                    if p.view is None:
                        continue
                    nv = dict(p.view)
                    for k, val in patch.items():
                        if k in ("id", "sent"):
                            continue
                        if val is None:
                            nv.pop(k, None)
                        else:
                            nv[k] = val
                    p.view = nv
                if p.conn is not None:
                    p.conn.put({"t": "view", "view": p.view, "done": p.done, "now": at})
            HUB.dirty = True
            out = {"ok": True, "at": at, "view_id": view_id,
                   "delivered": [p.id for p in targets]}
        self.reply(200, out)

    def kick(self, code, data):
        with HUB.lock:
            r = self.room(code)
            self.need_host(r, data.get("token"))
            p = r.players.get(data.get("player")) if isinstance(data.get("player"), str) else None
            if p is None:
                raise ApiError(410, "gone", "Игрока нет в комнате")
            self._remove_player(r, p, {"t": "kicked"})
        self.reply(200, {"ok": True})

    def story_post(self, code, data):
        """Host: keep a story (any JSON object up to MAX_STORY bytes) -> {id, path}. With "id" of a story this
        room made before, that story is replaced."""
        story = data.get("story")
        if not isinstance(story, dict) or not story:
            raise ApiError(400, "bad_story", "Нужна история (JSON-объект)")
        if len(json.dumps(story, ensure_ascii=False).encode("utf-8")) > MAX_STORY:
            raise ApiError(413, "too_large", "Слишком длинная история")
        with HUB.lock:
            r = self.room(code)
            self.need_host(r, data.get("token"))
            r.touch()
            sid = HUB.add_story(r, story, data.get("id"))
        threading.Thread(target=HUB.save_stories, daemon=True).start()
        self.reply(200, {"ok": True, "id": sid, "path": "/story/" + sid})

    def story_get(self, sid):
        with HUB.lock:
            st = HUB.stories.get(sid) if STORY_ID_RE.match(sid or "") else None
            if st is None or st["at"] < now_ms() - STORY_TTL * 1000:
                raise ApiError(404, "no_story", "Такой истории нет (или её срок вышел)")
            out = {"ok": True, "id": st["id"], "at": st["at"], "story": st["story"]}
        self.reply(200, out)

    def close_room(self, code, data):
        with HUB.lock:
            r = self.room(code)
            self.need_host(r, data.get("token"))
            HUB.drop_room(r, "closed")
        self.reply(200, {"ok": True})

    # -- Server-Sent Events --------------------------------------------------

    def host_stream(self, code, q):
        with HUB.lock:
            r = self.room(code)
            self.need_host(r, q.get("token"))
            r.touch()
            if r.set_lang(q.get("lang")):
                HUB.dirty = True
            conn = Conn()
            if r.host is not None:
                r.host.close({"t": "replaced"})       # newest host connection wins
            r.host = conn
            conn.put({"t": "hello", "room": r.info(), "boot": BOOT, "seq": r.seq,
                      "players": r.roster(), "now": now_ms()})
            # replay what the host missed while its stream was down
            try:
                since = int(q.get("since", ""))
            except ValueError:
                since = None
            if since is not None:
                # same hub process: only what came after `since`. The hub was
                # restarted in between: numbering began again, so everything
                # logged since the restart is new to this host.
                fresh = q.get("boot") != BOOT
                for msg in r.log:
                    if fresh or msg["seq"] > since:
                        conn.put(msg)
            for p in r.players.values():
                if p.conn is not None:   # + the room: a TV that came back in another language
                    p.conn.put({"t": "host", "online": True, "room": r.info()})
        try:
            self.pump(conn)
        finally:
            with HUB.lock:
                if r.host is conn:
                    r.host = None
                    for p in r.players.values():
                        if p.conn is not None:
                            p.conn.put({"t": "host", "online": False})

    def player_stream(self, code, q):
        with HUB.lock:
            r = self.room(code)
            p = self.need_player(r, q.get("id"), q.get("key"))
            r.touch()
            conn = Conn()
            was_online = p.conn is not None
            if was_online:
                p.conn.close({"t": "replaced"})       # newest tab wins
            p.conn = conn
            hello = {"t": "hello", "player": {"id": p.id, "name": p.name},
                     "room": r.info(), "view": p.view, "done": p.done,
                     "host_online": r.host is not None, "boot": BOOT, "now": now_ms()}
            if p.view and p.view.get("type") == "draw" and p.sketch and \
                    p.sketch.get("view_id") == p.view.get("id"):
                hello["sketch"] = p.sketch        # a reloaded phone gets its drawing back
            conn.put(hello)
            if not p.seen:
                p.seen = True
                HUB.dirty = True
                r.to_host({"t": "join", "player": p.public(), "now": now_ms()})
            elif not was_online:
                r.to_host({"t": "rejoin", "player": p.public(), "now": now_ms()})
        try:
            self.pump(conn)
        finally:
            with HUB.lock:
                if p.conn is conn:
                    p.conn = None
                    if r.players.get(p.id) is p and HUB.rooms.get(r.code) is r:
                        r.to_host({"t": "leave", "player": p.public(), "now": now_ms()})

    def pump(self, conn):
        """Write queued messages to this SSE response until either side closes."""
        self.close_connection = True
        sock = self.connection
        sock.settimeout(SEND_TIMEOUT)
        try:
            sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        except OSError:
            pass
        self.send_response(200)
        self.cors()
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache, no-transform")
        self.send_header("X-Accel-Buffering", "no")
        self.send_header("Connection", "close")
        self.end_headers()
        try:
            # 2 KB of padding defeats buffering in old browser engines
            self.wfile.write((": " + " " * 2048 + "\nretry: 2000\n\n").encode("utf-8"))
            last_write = time.time()
            while True:
                try:
                    msgs = [conn.q.get(timeout=1.0)]
                except queue.Empty:
                    msgs = []
                while True:
                    try:
                        msgs.append(conn.q.get_nowait())
                    except queue.Empty:
                        break
                out, stop = [], False
                for m in msgs:
                    if m is _CLOSE:
                        stop = True
                        break
                    line = "data: " + json.dumps(m, ensure_ascii=False, separators=(",", ":")) + "\n\n"
                    if m.get("t") == "event":
                        line = "id: %d\n%s" % (m["seq"], line)
                    out.append(line)
                if not out and not stop and time.time() - last_write >= PING_EVERY:
                    out.append(": keep-alive\ndata: {\"t\":\"ping\",\"now\":%d}\n\n" % now_ms())
                if out:
                    self.wfile.write("".join(out).encode("utf-8"))
                    last_write = time.time()
                if stop or HUB.stopping:
                    break
                # has the client gone away? (a closed socket becomes readable with EOF)
                readable, _, _ = select.select([sock], [], [], 0)
                if readable:
                    try:
                        if not sock.recv(1024):
                            break
                    except (BlockingIOError, InterruptedError):
                        pass
        except (OSError, ValueError):
            pass


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 256

    def handle_error(self, request, client_address):
        if VERBOSE:
            ThreadingHTTPServer.handle_error(self, request, client_address)


def lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except OSError:
        return "127.0.0.1"


def main():
    global HUB, PACKS, VERBOSE, MAX_ROOMS, MAX_PLAYERS, ROOM_TTL
    ap = argparse.ArgumentParser(
        description="Party Hub: phones as controllers for TV games + content packs (LAN only).")
    ap.add_argument("--host", default="0.0.0.0", help="address to listen on (default 0.0.0.0)")
    ap.add_argument("--port", type=int, default=8787)
    ap.add_argument("--state", default=os.path.join(ROOT, "party-state.json"),
                    help="file where rooms are kept across restarts")
    ap.add_argument("--no-state", action="store_true", help="keep rooms in memory only")
    ap.add_argument("--max-rooms", type=int, default=MAX_ROOMS)
    ap.add_argument("--max-players", type=int, default=MAX_PLAYERS)
    ap.add_argument("--ttl", type=int, default=ROOM_TTL, help="room inactivity timeout, seconds")
    ap.add_argument("--verbose", action="store_true", help="log every request")
    g = ap.add_argument_group("content packs")
    g.add_argument("--packs-dir", default=os.path.join(ROOT, "packs"))
    g.add_argument("--data-dir", default=os.path.join(ROOT, "data"))
    g.add_argument("--no-packs", action="store_true", help="do not load or build packs")
    g.add_argument("--no-build", action="store_true",
                   help="serve cached packs but never build (no outgoing requests)")
    g.add_argument("--build-pack", metavar="NAME",
                   help="build one pack once, print a summary and exit")
    g.add_argument("--out", metavar="FILE", help="with --build-pack: write the result here")
    g.add_argument("--user-agent", default="tvgames-hub/0.1 (home LAN party hub)",
                   help="User-Agent for outgoing requests (Wikimedia requires a descriptive one)")
    g.add_argument("--fetch-interval", type=float, default=1.0,
                   help="minimum seconds between two requests to the same host")
    g.add_argument("--fetch-timeout", type=float, default=60.0)
    g.add_argument("--fetch-retries", type=int, default=4, help="attempts per request")
    g.add_argument("--fetch-backoff", type=float, default=2.0,
                   help="first retry delay, seconds; doubles each time")
    g.add_argument("--rebuild-interval", type=float, default=60.0,
                   help="minimum seconds between manual rebuilds of one pack")
    g.add_argument("--sparql-url", default="https://query.wikidata.org/sparql")
    g.add_argument("--wiki-api-url", default="https://{lang}.wikipedia.org/w/api.php")
    g.add_argument("--commons-api-url", default="https://commons.wikimedia.org/w/api.php")
    args = ap.parse_args()
    VERBOSE = args.verbose
    MAX_ROOMS, MAX_PLAYERS, ROOM_TTL = args.max_rooms, args.max_players, args.ttl

    fetcher = Fetcher(args.user_agent, interval=args.fetch_interval, timeout=args.fetch_timeout,
                      retries=max(1, args.fetch_retries), backoff=args.fetch_backoff,
                      sparql_url=args.sparql_url, wiki_api_url=args.wiki_api_url,
                      commons_api_url=args.commons_api_url)
    if args.build_pack:
        sys.exit(build_pack_cli(args, fetcher))

    HUB = Hub(None if args.no_state else args.state)
    if not args.no_packs:
        PACKS = Packs(args.packs_dir, args.data_dir, fetcher, args.rebuild_interval)
    httpd = Server((args.host, args.port), Handler)
    threading.Thread(target=HUB.janitor, daemon=True).start()
    if PACKS is not None and not args.no_build:
        threading.Thread(target=PACKS.loop, daemon=True).start()

    def stop(*_):
        HUB.stopping = True
        if PACKS is not None:
            PACKS.stopping = True
            PACKS.wake.set()
        threading.Thread(target=httpd.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)

    print("Party Hub %s  http://%s:%d/  rooms restored: %d, packs: %d (%d cached)"
          % (VERSION, lan_ip(), args.port, len(HUB.rooms),
             len(PACKS.modules) if PACKS else 0, len(PACKS.cache) if PACKS else 0), flush=True)
    try:
        httpd.serve_forever()
    finally:
        HUB.stopping = True
        HUB.save()
        HUB.save_stories()
        httpd.server_close()


if __name__ == "__main__":
    main()
