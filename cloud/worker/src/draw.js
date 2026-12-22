// Drawings of the "draw" view — a straight port of party/server.py 1.2.0
// (sketch_of, sketch_limit, apply_draw, drawing_size_ok).
//
// A drawing is a list of strokes {"id", "c", "w", "p"}: id = phone-chosen int,
// c = "#rrggbb" or "E" (eraser), w = width (1..250, 1/1000 of the canvas width),
// p = points, each x and y as two base64url digits (0..1023). Ops of one "draw" event:
//   ["n", id, c, w, p] new stroke   ["a", id, p] more points   ["u", id] undo   ["x"] clear

import { ApiError, L, byteLen } from "./common.js";

const COORD = "[0-9A-F][0-9A-Za-z_-]";
const PTS_RE = new RegExp("^(?:" + COORD + COORD + ")*$");
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function sketchOf(p, viewId) {
  let sk = p.sketch;
  if (!sk || typeof sk !== "object" || sk.view_id !== viewId) {
    sk = p.sketch = { view_id: viewId, strokes: [], rev: 0, points: 0 };
  }
  return sk;
}

export function sketchLimit(view) {
  let n = parseInt(view && view.max_points, 10);
  if (!n) n = L.DEFAULT_SKETCH_POINTS;
  return Math.max(100, Math.min(L.MAX_SKETCH_POINTS, n));
}

function goodId(v) {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 1e7;
}

function goodPts(v) {
  return typeof v === "string" && v.length % 4 === 0 && PTS_RE.test(v);
}

const BAD = () => new ApiError(400, "bad_draw", "Неверные данные рисунка");

// Validate a batch completely, then apply it (all or nothing). Returns the new rev.
export function applyDraw(sk, value, limit) {
  const ops = value && typeof value === "object" && !Array.isArray(value) ? value.ops : null;
  if (!Array.isArray(ops) || !ops.length || ops.length > 400) throw BAD();
  const ids = new Map(sk.strokes.map((st) => [st.id, st.p.length / 4]));
  let points = sk.points, strokes = sk.strokes.length;
  for (const op of ops) {
    const kind = Array.isArray(op) && op.length ? op[0] : null;
    if (kind === "n" && op.length === 5) {
      const [, sid, c, w, pts] = op;
      if (!goodId(sid) || ids.has(sid) || !goodPts(pts) ||
          !(c === "E" || (typeof c === "string" && COLOR_RE.test(c))) ||
          !(typeof w === "number" && Number.isInteger(w) && w >= 1 && w <= 250)) throw BAD();
      ids.set(sid, pts.length / 4);
      points += pts.length / 4;
      strokes += 1;
    } else if (kind === "a" && op.length === 3) {
      if (!goodId(op[1]) || !ids.has(op[1]) || !goodPts(op[2])) throw BAD();
      points += op[2].length / 4;
    } else if (kind === "u" && op.length === 2) {
      if (!goodId(op[1])) throw BAD();
      if (ids.has(op[1])) {
        points -= ids.get(op[1]);
        ids.delete(op[1]);
        strokes -= 1;
      }
    } else if (kind === "x" && op.length === 1) {
      ids.clear();
      points = 0;
      strokes = 0;
    } else {
      throw BAD();
    }
    if (points > limit || strokes > L.MAX_SKETCH_STROKES) throw new ApiError(413, "too_large", "Холст заполнен");
  }
  const lst = sk.strokes;
  for (const op of ops) {
    if (op[0] === "n") lst.push({ id: op[1], c: op[2], w: op[3], p: op[4] });
    else if (op[0] === "a") {
      for (let i = lst.length - 1; i >= 0; i--) if (lst[i].id === op[1]) { lst[i].p += op[2]; break; }
    } else if (op[0] === "u") {
      for (let i = lst.length - 1; i >= 0; i--) if (lst[i].id === op[1]) lst.splice(i, 1);
    } else lst.length = 0;
  }
  sk.points = points;
  sk.rev += 1;
  return sk.rev;
}

// A view may carry a finished drawing in "drawing"; it has its own size cap.
export function drawingSizeOk(payload) {
  const rest = {};
  for (const k of Object.keys(payload)) if (k !== "drawing") rest[k] = payload[k];
  if (byteLen(rest) > L.MAX_VIEW) return false;
  if (payload.drawing !== undefined && payload.drawing !== null && byteLen(payload.drawing) > L.MAX_DRAWING) return false;
  return true;
}
