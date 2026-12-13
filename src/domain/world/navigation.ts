import { isBlocked, type Vec2 } from "./collision";
import type { Collider, Rect } from "./types";

/**
 * Grid navigation for click-to-move (player now, agents later).
 *
 * The floor is rasterised into a grid of walkable cells (a cell is walkable when a
 * character standing at its centre would not touch any collider). A* finds a route,
 * then line-of-sight smoothing turns the staircase of cells into a few straight legs,
 * so characters walk natural lines instead of grid zig-zags.
 */
export interface NavGrid {
  minX: number;
  minZ: number;
  cell: number;
  cols: number;
  rows: number;
  /** 1 = walkable. */
  walkable: Uint8Array;
  radius: number;
  colliders: Collider[];
}

export function buildNavGrid(bounds: Rect, colliders: Collider[], radius: number, cell = 0.25): NavGrid {
  const cols = Math.ceil((bounds.maxX - bounds.minX) / cell);
  const rows = Math.ceil((bounds.maxZ - bounds.minZ) / cell);
  const walkable = new Uint8Array(cols * rows);
  const r = radius + 0.05; // small safety margin so paths don't graze walls
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = bounds.minX + (i + 0.5) * cell;
      const z = bounds.minZ + (j + 0.5) * cell;
      walkable[j * cols + i] = isBlocked({ x, z }, r, colliders) ? 0 : 1;
    }
  }
  return { minX: bounds.minX, minZ: bounds.minZ, cell, cols, rows, walkable, radius, colliders };
}

function toCell(g: NavGrid, p: Vec2) {
  return {
    i: Math.min(g.cols - 1, Math.max(0, Math.floor((p.x - g.minX) / g.cell))),
    j: Math.min(g.rows - 1, Math.max(0, Math.floor((p.z - g.minZ) / g.cell))),
  };
}

function cellCenter(g: NavGrid, i: number, j: number): Vec2 {
  return { x: g.minX + (i + 0.5) * g.cell, z: g.minZ + (j + 0.5) * g.cell };
}

const walk = (g: NavGrid, i: number, j: number) => i >= 0 && j >= 0 && i < g.cols && j < g.rows && g.walkable[j * g.cols + i] === 1;

/** Nearest walkable point to `p` (searches outward ring by ring). */
export function nearestWalkable(g: NavGrid, p: Vec2, maxRadius = 4): Vec2 | null {
  if (p.x < g.minX || p.z < g.minZ || p.x > g.minX + g.cols * g.cell || p.z > g.minZ + g.rows * g.cell) return null;
  const c = toCell(g, p);
  if (walk(g, c.i, c.j) && !isBlocked(p, g.radius, g.colliders)) return p;
  const maxR = Math.ceil(maxRadius / g.cell);
  for (let r = 1; r <= maxR; r++) {
    let best: Vec2 | null = null;
    let bestD = Infinity;
    for (let dj = -r; dj <= r; dj++)
      for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        if (!walk(g, c.i + di, c.j + dj)) continue;
        const q = cellCenter(g, c.i + di, c.j + dj);
        const d = Math.hypot(q.x - p.x, q.z - p.z);
        if (d < bestD) {
          bestD = d;
          best = q;
        }
      }
    if (best) return best;
  }
  return null;
}

/** True if a character can walk in a straight line from a to b. */
export function lineOfSight(g: NavGrid, a: Vec2, b: Vec2): boolean {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.max(1, Math.ceil(d / (g.cell * 0.5)));
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const p = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
    const c = toCell(g, p);
    if (!walk(g, c.i, c.j)) return false;
  }
  return true;
}

/** Binary min-heap of (node, score) pairs; scores are fixed at push time (lazy deletion). */
class Heap {
  private nodes: number[] = [];
  private scores: number[] = [];
  get size() {
    return this.nodes.length;
  }
  private swap(a: number, b: number) {
    [this.nodes[a], this.nodes[b]] = [this.nodes[b], this.nodes[a]];
    [this.scores[a], this.scores[b]] = [this.scores[b], this.scores[a]];
  }
  push(n: number, score: number) {
    this.nodes.push(n);
    this.scores.push(score);
    let i = this.nodes.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.scores[p] <= this.scores[i]) break;
      this.swap(p, i);
      i = p;
    }
  }
  pop() {
    const top = this.nodes[0];
    const lastN = this.nodes.pop()!;
    const lastS = this.scores.pop()!;
    if (this.nodes.length) {
      this.nodes[0] = lastN;
      this.scores[0] = lastS;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < this.nodes.length && this.scores[l] < this.scores[m]) m = l;
        if (r < this.nodes.length && this.scores[r] < this.scores[m]) m = r;
        if (m === i) break;
        this.swap(m, i);
        i = m;
      }
    }
    return top;
  }
}

/**
 * Finds a smoothed walking route from `from` to `to`.
 * Returns the waypoints after the start (the last one is the goal), or null when unreachable.
 */
export function findPath(g: NavGrid, from: Vec2, to: Vec2): Vec2[] | null {
  const goal = nearestWalkable(g, to);
  if (!goal) return null;
  const startP = nearestWalkable(g, from, 2) ?? from;
  if (lineOfSight(g, startP, goal)) return [goal];

  const s = toCell(g, startP);
  const e = toCell(g, goal);
  const N = g.cols * g.rows;
  const gScore = new Float32Array(N).fill(Infinity);
  const came = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  const si = s.j * g.cols + s.i;
  const ei = e.j * g.cols + e.i;
  const h = (i: number, j: number) => {
    const dx = Math.abs(i - e.i);
    const dz = Math.abs(j - e.j);
    return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
  };
  gScore[si] = 0;
  const open = new Heap();
  open.push(si, h(s.i, s.j));
  const DIRS = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, Math.SQRT2],
    [1, -1, Math.SQRT2],
    [-1, 1, Math.SQRT2],
    [-1, -1, Math.SQRT2],
  ];
  let found = false;
  while (open.size) {
    const cur = open.pop();
    if (cur === ei) {
      found = true;
      break;
    }
    if (closed[cur]) continue;
    closed[cur] = 1;
    const ci = cur % g.cols;
    const cj = (cur - ci) / g.cols;
    for (const [di, dj, cost] of DIRS) {
      const ni = ci + di;
      const nj = cj + dj;
      if (!walk(g, ni, nj)) continue;
      // No corner cutting past blocked cells.
      if (di !== 0 && dj !== 0 && (!walk(g, ci + di, cj) || !walk(g, ci, cj + dj))) continue;
      const n = nj * g.cols + ni;
      if (closed[n]) continue;
      const tentative = gScore[cur] + cost;
      if (tentative < gScore[n]) {
        gScore[n] = tentative;
        came[n] = cur;
        open.push(n, tentative + h(ni, nj));
      }
    }
  }
  if (!found) return null;

  const cells: Vec2[] = [];
  for (let c = ei; c !== -1 && c !== si; c = came[c]) {
    const i = c % g.cols;
    cells.push(cellCenter(g, i, (c - i) / g.cols));
  }
  cells.reverse();
  cells[cells.length - 1] = goal;

  // String-pulling: keep only the waypoints needed to stay in line of sight.
  const out: Vec2[] = [];
  let anchor = startP;
  let k = 0;
  while (k < cells.length) {
    let far = k;
    for (let m = cells.length - 1; m > k; m--) {
      if (lineOfSight(g, anchor, cells[m])) {
        far = m;
        break;
      }
    }
    out.push(cells[far]);
    anchor = cells[far];
    k = far + 1;
  }
  return out;
}

export function pathLength(from: Vec2, path: Vec2[]) {
  let d = 0;
  let p = from;
  for (const q of path) {
    d += Math.hypot(q.x - p.x, q.z - p.z);
    p = q;
  }
  return d;
}
