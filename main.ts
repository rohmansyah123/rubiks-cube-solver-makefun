// Rubik's Cube solver for make.fun — rubiks-cube-solver-01-run-20261206
// Kociemba two-phase solver, pure JS, deterministic (node-count budgets only).
// Input:  /input/i001..i010/cube.txt  (54-letter facelet string, Kociemba order U,R,F,D,L,B)
// Output: /output/<id>/solution.txt  (moves separated by spaces, HTM: U U2 U' ...)
// One run answers all 10 cubes within 60s wall; two runs must write identical bytes.

const fs = require('node:fs');
const path = require('node:path');

// ---------- moves ----------
// 18 moves: for face f (0=U,1=R,2=F,3=D,4=L,5=B) and power p (0=90cw,1=180,2=90ccw)
// move index m = f*3 + p. Face letters and suffixes.
const FACE = ['U', 'R', 'F', 'D', 'L', 'B'];
const SUF = ['', '2', "'"];
// phase-2 moves only (U/D quarter + half turns): indices in the 18-move list
// U=0,U2=1,U'=2, D=9,D2=10,D'=11, R2=4, L2=13, F2=7, B2=16
const P2MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16]; // U,U2,U',D,D2,D',R2,L2,F2,B2

// Cubie move tables for the 6 clockwise quarter turns (Kociemba).
// cp[i] = corner that moves TO position i; co[i] = orientation delta added.
// ep[i] = edge that moves TO position i; eo[i] = orientation delta added.
// Corner order: 0=URF 1=UFL 2=ULB 3=UBR 4=DFR 5=DLF 6=DBL 7=DRB
// Edge order:   0=UR 1=UF 2=UL 3=UB 4=DR 5=DF 6=DL 7=DB 8=FR 9=FL 10=BL 11=BR
const CP = [
  [3, 0, 1, 2, 4, 5, 6, 7], // U
  [4, 1, 2, 0, 7, 5, 6, 3], // R
  [1, 5, 2, 3, 0, 4, 6, 7], // F
  [0, 1, 2, 3, 5, 6, 7, 4], // D
  [0, 2, 6, 3, 4, 1, 5, 7], // L
  [0, 1, 3, 7, 4, 5, 2, 6], // B
];
const CO = [
  [0, 0, 0, 0, 0, 0, 0, 0], // U
  [2, 0, 0, 1, 1, 0, 0, 2], // R
  [1, 2, 0, 0, 2, 1, 0, 0], // F
  [0, 0, 0, 0, 0, 0, 0, 0], // D
  [0, 1, 2, 0, 0, 2, 1, 0], // L
  [0, 0, 1, 2, 0, 0, 2, 1], // B
];
const EP = [
  [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], // U
  [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], // R
  [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], // F
  [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], // D
  [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], // L
  [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], // B
];
const EO = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // U
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // R
  [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0], // F
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // D
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // L
  [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1], // B
];

// ---------- cube ----------
// A cube is {cp:Uint8Array(8), co:Uint8Array(8), ep:Uint8Array(12), eo:Uint8Array(12)}
function solvedCube() {
  return {
    cp: Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7]),
    co: new Uint8Array(8),
    ep: Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]),
    eo: new Uint8Array(12),
  };
}
function cloneCube(c) {
  return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() };
}
// apply one clockwise quarter turn of face f (0..5) to cube c (in place)
function applyQ(c, f) {
  const cp = CP[f], co = CO[f], ep = EP[f], eo = EO[f];
  const ncp = new Uint8Array(8), nco = new Uint8Array(8);
  const nep = new Uint8Array(12), neo = new Uint8Array(12);
  for (let i = 0; i < 8; i++) { ncp[i] = c.cp[cp[i]]; nco[i] = (c.co[cp[i]] + co[i]) % 3; }
  for (let i = 0; i < 12; i++) { nep[i] = c.ep[ep[i]]; neo[i] = (c.eo[ep[i]] + eo[i]) % 2; }
  c.cp = ncp; c.co = nco; c.ep = nep; c.eo = neo;
}
// apply move m (0..17) to cube c (in place). m = face*3 + power (0=cw,1=180,2=ccw)
function applyMove(c, m) {
  const f = (m / 3) | 0, p = m % 3;
  if (p === 0) applyQ(c, f);
  else if (p === 1) { applyQ(c, f); applyQ(c, f); }
  else { applyQ(c, f); applyQ(c, f); applyQ(c, f); }
}
function isSolved(c) {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}
// inverse of move m
function invMove(m) { const f = (m / 3) | 0, p = m % 3; return f * 3 + (p === 0 ? 2 : p === 2 ? 0 : 1); }
function moveName(m) { return FACE[(m / 3) | 0] + SUF[m % 3]; }
function parseMove(tok) {
  const f = FACE.indexOf(tok[0]);
  if (f < 0) return -1;
  if (tok.length === 1) return f * 3;
  if (tok === FACE[f] + '2') return f * 3 + 1;
  if (tok === FACE[f] + "'") return f * 3 + 2;
  return -1;
}

// ---------- facelets ----------
// facelet index of each corner sticker: cornerFacelet[corner][orientation]
// orientation 0 = U/D face sticker, 1/2 = the other two faces in fixed order.
const cornerFacelet = [
  [8, 9, 20],   // URF: U8 R0 F2
  [6, 18, 38],  // UFL: U6 F0 L2
  [0, 36, 47],  // ULB: U0 L0 B2
  [2, 45, 11],  // UBR: U2 B0 R2
  [29, 26, 15], // DFR: D2 F8 R6
  [27, 44, 24], // DLF: D0 L8 F6
  [33, 53, 42], // DBL: D6 B8 L6
  [35, 17, 51], // DRB: D8 R8 B6
];
// facelet index of each edge sticker: edgeFacelet[edge][orientation]
const edgeFacelet = [
  [5, 10],  // UR: U5 R1
  [7, 19],  // UF: U7 F1
  [3, 37],  // UL: U3 L1
  [1, 46],  // UB: U1 B1
  [32, 16], // DR: D5 R7
  [34, 25], // DF: D7 F7
  [30, 43], // DL: D3 L7
  [28, 52], // DB: D1 B7
  [23, 12], // FR: F5 R3
  [21, 41], // FL: F3 L5
  [48, 39], // BL: B3 L3
  [50, 14], // BR: B5 R5
];
// facelet letter of a face: U=0,R=1,F=2,D=3,L=4,B=5
const FACELET_FACE = new Uint8Array(54);
for (let f = 0; f < 6; f++) for (let i = 0; i < 9; i++) FACELET_FACE[f * 9 + i] = f;
// cubie -> 54-char facelet string (letters U,R,F,D,L,B)
function cubeToFacelet(c) {
  const s = new Array(54);
  // centers never move: face f center is at f*9+4
  for (let f = 0; f < 6; f++) s[f * 9 + 4] = FACE[f];
  for (let i = 0; i < 8; i++) {
    const cubie = c.cp[i], ori = c.co[i];
    // the sticker on facelet cornerFacelet[i][0] is the face of cubie (cubie, ori)
    // cubie k has faces: its "0" face is U if k<4 else D; orientation ori rotates.
    for (let o = 0; o < 3; o++) {
      const facelet = cornerFacelet[i][o];
      // which face of the cubie is on this facelet: (o - ori + 3) % 3 gives the
      // cubie's face index in the corner's own face order.
      const cf = cornerFaceOf(cubie, (o - ori + 3) % 3);
      s[facelet] = FACE[cf];
    }
  }
  for (let i = 0; i < 12; i++) {
    const cubie = c.ep[i], ori = c.eo[i];
    for (let o = 0; o < 2; o++) {
      const facelet = edgeFacelet[i][o];
      const ef = edgeFaceOf(cubie, (o - ori + 2) % 2);
      s[facelet] = FACE[ef];
    }
  }
  return s.join('');
}
// faces of corner cubie k in its own order (0-face first): URF->(U,R,F) etc.
function cornerFaceOf(k, o) {
  // corner k: 0=URF(0,1,2) 1=UFL(0,2,4) 2=ULB(0,4,5) 3=UBR(0,5,1)
  //           4=DFR(3,2,1) 5=DLF(3,4,2) 6=DBL(3,5,4) 7=DRB(3,1,5)
  const T = [[0, 1, 2], [0, 2, 4], [0, 4, 5], [0, 5, 1], [3, 2, 1], [3, 4, 2], [3, 5, 4], [3, 1, 5]];
  return T[k][o];
}
function edgeFaceOf(k, o) {
  // edge k: 0=UR(0,1) 1=UF(0,2) 2=UL(0,4) 3=UB(0,5) 4=DR(3,1) 5=DF(3,2)
  //         6=DL(3,4) 7=DB(3,5) 8=FR(2,1) 9=FL(2,4) 10=BL(5,4) 11=BR(5,1)
  const T = [[0, 1], [0, 2], [0, 4], [0, 5], [3, 1], [3, 2], [3, 4], [3, 5], [2, 1], [2, 4], [5, 4], [5, 1]];
  return T[k][o];
}
// 54-char facelet string -> cubie cube. Returns null if invalid.
function faceletToCube(str) {
  if (typeof str !== 'string' || str.length < 54) return null;
  const f = new Uint8Array(54);
  for (let i = 0; i < 54; i++) {
    const idx = FACE.indexOf(str[i]);
    if (idx < 0) return null;
    f[i] = idx;
  }
  const c = solvedCube();
  // corners: for each position i, find which cubie is there by its 3 facelet colours
  for (let i = 0; i < 8; i++) {
    const cols = [f[cornerFacelet[i][0]], f[cornerFacelet[i][1]], f[cornerFacelet[i][2]]];
    let found = -1, ori = -1;
    for (let k = 0; k < 8; k++) {
      const faces = [cornerFaceOf(k, 0), cornerFaceOf(k, 1), cornerFaceOf(k, 2)];
      for (let o = 0; o < 3; o++) {
        if (faces[o] === cols[0] && faces[(o + 1) % 3] === cols[1] && faces[(o + 2) % 3] === cols[2]) {
          found = k; ori = o; break;
        }
      }
      if (found >= 0) break;
    }
    if (found < 0) return null;
    c.cp[i] = found;
    // orientation: the cubie's 0-face is on facelet cornerFacelet[i][ori]; we need
    // co such that (0 - co) mod 3 = ori ... co = (3 - ori) % 3
    c.co[i] = (3 - ori) % 3;
  }
  for (let i = 0; i < 12; i++) {
    const cols = [f[edgeFacelet[i][0]], f[edgeFacelet[i][1]]];
    let found = -1, ori = -1;
    for (let k = 0; k < 12; k++) {
      const faces = [edgeFaceOf(k, 0), edgeFaceOf(k, 1)];
      for (let o = 0; o < 2; o++) {
        if (faces[o] === cols[0] && faces[(o + 1) % 2] === cols[1]) { found = k; ori = o; break; }
      }
      if (found >= 0) break;
    }
    if (found < 0) return null;
    c.ep[i] = found;
    c.eo[i] = (2 - ori) % 2;
  }
  return c;
}

// ---------- coordinates ----------
// twist: co[0..6] as base-3 (co[0] most significant), 0..2186
function twistOf(c) { let t = 0; for (let i = 0; i < 7; i++) t = t * 3 + c.co[i]; return t; }
function twistToCo(t) {
  const co = new Uint8Array(8); let s = 0;
  for (let i = 6; i >= 0; i--) { co[i] = t % 3; s += co[i]; t = (t / 3) | 0; }
  co[7] = (3 - (s % 3)) % 3;
  return co;
}
// flip: eo[0..10] as base-2 (eo[0] most significant), 0..2047
function flipOf(c) { let f = 0; for (let i = 0; i < 11; i++) f = f * 2 + c.eo[i]; return f; }
function flipToEo(f) {
  const eo = new Uint8Array(12); let s = 0;
  for (let i = 10; i >= 0; i--) { eo[i] = f % 2; s += eo[i]; f = (f / 2) | 0; }
  eo[11] = s % 2;
  return eo;
}
// binomial C(n,k) small table
const CNK = [];
for (let n = 0; n <= 12; n++) { CNK[n] = []; for (let k = 0; k <= 4; k++) CNK[n][k] = 0; }
for (let n = 0; n <= 12; n++) { CNK[n][0] = 1; for (let k = 1; k <= 4 && k <= n; k++) CNK[n][k] = CNK[n - 1][k - 1] + CNK[n - 1][k]; }
// slice: combination index (0..494) of the 4 positions holding middle edges (ep>=8).
// Positions are reversed (q = 11-p) so the solved cube ({8,9,10,11}) maps to 0.
function sliceOf(c) {
  const pos = [];
  for (let i = 0; i < 12; i++) if (c.ep[i] >= 8) pos.push(i);
  const q0 = 11 - pos[3], q1 = 11 - pos[2], q2 = 11 - pos[1], q3 = 11 - pos[0];
  return CNK[q0][1] + CNK[q1][2] + CNK[q2][3] + CNK[q3][4];
}
function sliceToPositions(s) {
  // invert: find q (a combination) with s = C(q0,1)+C(q1,2)+C(q2,3)+C(q3,4),
  // then positions are 11-q reversed.
  const q = [0, 0, 0, 0];
  let rem = s;
  for (let k = 4; k >= 1; k--) {
    let p = k - 1;
    while (p + 1 <= 12 && CNK[p + 1][k] <= rem) p++;
    q[k - 1] = p; rem -= CNK[p][k];
  }
  return [11 - q[3], 11 - q[2], 11 - q[1], 11 - q[0]];
}
// factorial (Lehmer) permutation index
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function permIndex(p) { // p: array of distinct 0..n-1, returns 0..n!-1
  const n = p.length; let idx = 0;
  for (let i = 0; i < n; i++) {
    let cnt = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) cnt++;
    idx += cnt * FACT[n - 1 - i];
  }
  return idx;
}
function indexToPerm(idx, n) {
  const p = new Array(n); const used = new Array(n).fill(false);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const d = (idx / f) | 0; idx -= d * f;
    let cnt = -1;
    for (let v = 0; v < n; v++) if (!used[v]) { cnt++; if (cnt === d) { p[i] = v; used[v] = true; break; } }
  }
  return p;
}
function cornerPermOf(c) { return permIndex(Array.from(c.cp)); }
function edgePermOf(c) { // permutation of the 8 UD edges (ep<8) in position order
  const p = [];
  for (let i = 0; i < 12; i++) if (c.ep[i] < 8) p.push(c.ep[i]);
  return permIndex(p);
}
function slicePermOf(c) { // permutation of the 4 middle edges (ep>=8) in position order
  const p = [];
  for (let i = 0; i < 12; i++) if (c.ep[i] >= 8) p.push(c.ep[i] - 8);
  return permIndex(p);
}

// ---------- move tables (generated once at startup) ----------
let twistMove, flipMove, sliceMove, cpMove, epMove, spMove;
function buildMoveTables() {
  twistMove = new Uint16Array(2187 * 18);
  flipMove = new Uint16Array(2048 * 18);
  sliceMove = new Uint16Array(495 * 18);
  cpMove = new Uint16Array(40320 * 10);
  epMove = new Uint16Array(40320 * 10);
  spMove = new Uint8Array(24 * 10);
  const c = solvedCube();
  // twist / flip / slice (18 moves)
  for (let t = 0; t < 2187; t++) {
    const co = twistToCo(t);
    for (let m = 0; m < 18; m++) {
      const cc = solvedCube(); cc.co.set(co);
      applyMove(cc, m);
      twistMove[t * 18 + m] = twistOf(cc);
    }
  }
  for (let f = 0; f < 2048; f++) {
    const eo = flipToEo(f);
    for (let m = 0; m < 18; m++) {
      const cc = solvedCube(); cc.eo.set(eo);
      applyMove(cc, m);
      flipMove[f * 18 + m] = flipOf(cc);
    }
  }
  for (let s = 0; s < 495; s++) {
    const pos = sliceToPositions(s);
    for (let m = 0; m < 18; m++) {
      const cc = solvedCube();
      // place middle edges (8..11) at positions pos[0..3]; UD edges fill the rest in order
      const mid = [8, 9, 10, 11]; let mi = 0;
      const ud = [0, 1, 2, 3, 4, 5, 6, 7]; let ui = 0;
      for (let i = 0; i < 12; i++) {
        if (pos.includes(i)) cc.ep[i] = mid[mi++];
        else cc.ep[i] = ud[ui++];
      }
      applyMove(cc, m);
      sliceMove[s * 18 + m] = sliceOf(cc);
    }
  }
  // phase-2 tables (10 moves): corner perm, edge perm, slice perm
  for (let i = 0; i < 40320; i++) {
    const p = indexToPerm(i, 8);
    for (let j = 0; j < 10; j++) {
      const cc = solvedCube(); cc.cp.set(p);
      applyMove(cc, P2MOVES[j]);
      cpMove[i * 10 + j] = cornerPermOf(cc);
    }
  }
  for (let i = 0; i < 40320; i++) {
    const p = indexToPerm(i, 8);
    for (let j = 0; j < 10; j++) {
      const cc = solvedCube();
      for (let k = 0; k < 8; k++) cc.ep[k] = p[k];
      applyMove(cc, P2MOVES[j]);
      epMove[i * 10 + j] = edgePermOf(cc);
    }
  }
  for (let i = 0; i < 24; i++) {
    const p = indexToPerm(i, 4);
    for (let j = 0; j < 10; j++) {
      const cc = solvedCube();
      for (let k = 0; k < 4; k++) cc.ep[8 + k] = p[k] + 8;
      applyMove(cc, P2MOVES[j]);
      spMove[i * 10 + j] = slicePermOf(cc);
    }
  }
}

// ---------- pruning tables (BFS, generated once at startup) ----------
// flipSlice[flip*495+slice], twistSlice[twist*495+slice], cornSlice[cp*24+sp], edgeSlice[ep*24+sp]
let flipSlicePrun, twistSlicePrun, cornSlicePrun, edgeSlicePrun;
// The two coordinates need separate move tables, so BFS is done with a custom step.
// Generic BFS over pairs (a,b): nextA = moveA[a][m], nextB = moveB[b][m].
function bfsPair(sizeA, sizeB, moveA, moveB, nMoves) {
  const table = new Uint8Array(sizeA * sizeB);
  table.fill(255);
  const q = new Int32Array(sizeA * sizeB);
  let qh = 0, qt = 0;
  table[0] = 0; q[qt++] = 0;
  while (qh < qt) {
    const s = q[qh++];
    const a = (s / sizeB) | 0, b = s - a * sizeB;
    const d = table[s] + 1;
    for (let m = 0; m < nMoves; m++) {
      const ns = moveA[a * nMoves + m] * sizeB + moveB[b * nMoves + m];
      if (table[ns] === 255) { table[ns] = d; q[qt++] = ns; }
    }
  }
  return table;
}
function buildPruneTables() {
  flipSlicePrun = bfsPair(2048, 495, flipMove, sliceMove, 18);
  twistSlicePrun = bfsPair(2187, 495, twistMove, sliceMove, 18);
  cornSlicePrun = bfsPair(40320, 24, cpMove, spMove, 10);
  edgeSlicePrun = bfsPair(40320, 24, epMove, spMove, 10);
}

// ---------- search ----------
// Opposite face: U<->D, R<->L, F<->B
const OPP = [3, 4, 5, 0, 1, 2];

// Solve one cube with Kociemba two-phase, bounded by a node budget.
// Returns an array of move indices (0..17) or null if none found in budget.
// Deterministic: fixed move order, node-count budget only (never the clock).
function solveTwoPhase(c0, nodeBudget) {
  const t0 = twistOf(c0), f0 = flipOf(c0), s0 = sliceOf(c0);
  let best = null, bestLen = Infinity;
  let nodes = 0;
  const p1 = []; // current phase-1 moves

  function phase2(cp, ep, sp, maxD2) {
    const h2 = Math.max(cornSlicePrun[cp * 24 + sp], edgeSlicePrun[ep * 24 + sp]);
    const p2 = [];
    function dfs2(cp, ep, sp, depth, maxD) {
      if (nodes >= nodeBudget) return false;
      const h = Math.max(cornSlicePrun[cp * 24 + sp], edgeSlicePrun[ep * 24 + sp]);
      if (depth + h > maxD) return false;
      if (cp === 0 && ep === 0 && sp === 0) return true;
      if (depth === maxD) return false;
      for (let j = 0; j < 10; j++) {
        const m = P2MOVES[j], f = (m / 3) | 0;
        if (depth > 0) {
          const pf = (p2[depth - 1] / 3) | 0;
          if (f === pf) continue;
          if (f === OPP[pf] && f < pf) continue;
        }
        nodes++;
        p2.push(m);
        if (dfs2(cpMove[cp * 10 + j], epMove[ep * 10 + j], spMove[sp * 10 + j], depth + 1, maxD)) return true;
        p2.pop();
      }
      return false;
    }
    for (let d = h2; d <= maxD2; d++) {
      p2.length = 0;
      if (dfs2(cp, ep, sp, 0, d)) return p2.slice();
      if (nodes >= nodeBudget) return null;
    }
    return null;
  }

  function dfs1(tw, fl, sl, depth, maxD1) {
    if (nodes >= nodeBudget) return;
    if (tw === 0 && fl === 0 && sl === 0) {
      const L1 = depth;
      if (L1 < bestLen) {
        const cc = cloneCube(c0);
        for (let i = 0; i < p1.length; i++) applyMove(cc, p1[i]);
        const cp = cornerPermOf(cc), ep = edgePermOf(cc), sp = slicePermOf(cc);
        const maxD2 = bestLen === Infinity ? 18 : Math.min(18, bestLen - L1);
        if (maxD2 >= 0) {
          const sol2 = phase2(cp, ep, sp, maxD2);
          if (sol2) {
            const total = L1 + sol2.length;
            if (total < bestLen) { bestLen = total; best = p1.concat(sol2); }
          }
        }
      }
    }
    if (depth === maxD1) return;
    const h = Math.max(flipSlicePrun[fl * 495 + sl], twistSlicePrun[tw * 495 + sl]);
    if (depth + h > maxD1) return;
    for (let m = 0; m < 18; m++) {
      const f = (m / 3) | 0;
      if (depth > 0) {
        const pf = (p1[depth - 1] / 3) | 0;
        if (f === pf) continue;
        if (f === OPP[pf] && f < pf) continue;
      }
      nodes++;
      p1.push(m);
      dfs1(twistMove[tw * 18 + m], flipMove[fl * 18 + m], sliceMove[sl * 18 + m], depth + 1, maxD1);
      p1.pop();
      if (nodes >= nodeBudget) return;
    }
  }

  const h1 = Math.max(flipSlicePrun[f0 * 495 + s0], twistSlicePrun[t0 * 495 + s0]);
  for (let maxD1 = h1; maxD1 <= 12; maxD1++) {
    if (nodes >= nodeBudget) break;
    if (bestLen !== Infinity && maxD1 >= bestLen) break;
    p1.length = 0;
    dfs1(t0, f0, s0, 0, maxD1);
  }
  return best;
}

// Inverse cube (cubie): invCp[i] = j where cp[j] = i; invCo[i] = (3 - co[invCp[i]]) % 3.
function inverseCube(c) {
  const inv = solvedCube();
  for (let i = 0; i < 8; i++) inv.cp[c.cp[i]] = i;
  for (let i = 0; i < 8; i++) inv.co[i] = (3 - c.co[inv.cp[i]]) % 3;
  for (let i = 0; i < 12; i++) inv.ep[c.ep[i]] = i;
  for (let i = 0; i < 12; i++) inv.eo[i] = (2 - c.eo[inv.ep[i]]) % 2;
  return inv;
}
// Inverse of a move sequence: reverse order, invert each move.
function inverseMoves(moves) {
  const out = new Array(moves.length);
  for (let i = 0; i < moves.length; i++) out[i] = invMove(moves[moves.length - 1 - i]);
  return out;
}

// ---------- whole-cube rotations (for multiple views) ----------
// 3D position of each cubie (corner/edge) and normal of each face.
// Derived from the facelet tables above (Kociemba order), so rotations stay
// consistent with the facelet string the grader uses.
const CORNER_POS = [[1, 1, 1], [-1, 1, 1], [-1, 1, -1], [1, 1, -1], [1, -1, 1], [-1, -1, 1], [-1, -1, -1], [1, -1, -1]];
const EDGE_POS = [[1, 1, 0], [0, 1, 1], [-1, 1, 0], [0, 1, -1], [1, -1, 0], [0, -1, 1], [-1, -1, 0], [0, -1, -1], [1, 0, 1], [-1, 0, 1], [-1, 0, -1], [1, 0, -1]];
const FACE_NORM = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
// faceletCoord(i) = [x,y,z, nx,ny,nz] of facelet i, from the facelet tables.
const FACELET_COORD = new Array(54);
for (let f = 0; f < 6; f++) {
  const c = f * 9 + 4;
  FACELET_COORD[c] = [FACE_NORM[f][0], FACE_NORM[f][1], FACE_NORM[f][2], FACE_NORM[f][0], FACE_NORM[f][1], FACE_NORM[f][2]];
}
for (let i = 0; i < 8; i++) for (let o = 0; o < 3; o++) {
  const idx = cornerFacelet[i][o], f = (idx / 9) | 0;
  FACELET_COORD[idx] = [CORNER_POS[i][0], CORNER_POS[i][1], CORNER_POS[i][2], FACE_NORM[f][0], FACE_NORM[f][1], FACE_NORM[f][2]];
}
for (let i = 0; i < 12; i++) for (let o = 0; o < 2; o++) {
  const idx = edgeFacelet[i][o], f = (idx / 9) | 0;
  FACELET_COORD[idx] = [EDGE_POS[i][0], EDGE_POS[i][1], EDGE_POS[i][2], FACE_NORM[f][0], FACE_NORM[f][1], FACE_NORM[f][2]];
}
function faceletCoord(i) { return FACELET_COORD[i]; }
const COORD_TO_FACELET = new Map();
for (let i = 0; i < 54; i++) COORD_TO_FACELET.set(FACELET_COORD[i].join(','), i);
// Build a rotation: rot maps (x,y,z)->(x',y',z'). Returns {perm, faceMap}.
// perm[i] = destination facelet index of the sticker at i.
// faceMap[f] = rotated face index of original face f.
function buildRotation(rot) {
  const perm = new Uint8Array(54);
  for (let i = 0; i < 54; i++) {
    const co = faceletCoord(i);
    const p = rot(co[0], co[1], co[2]);
    const n = rot(co[3], co[4], co[5]);
    const j = COORD_TO_FACELET.get([p[0], p[1], p[2], n[0], n[1], n[2]].join(','));
    perm[i] = j;
  }
  const faceMap = new Array(6);
  for (let f = 0; f < 6; f++) faceMap[f] = (perm[f * 9] / 9) | 0;
  // inverse face map: rotated face -> original face
  const invFaceMap = new Array(6);
  for (let f = 0; f < 6; f++) invFaceMap[faceMap[f]] = f;
  return { perm, faceMap, invFaceMap };
}
const ROT_ID = buildRotation((x, y, z) => [x, y, z]);
const ROT_F2U = buildRotation((x, y, z) => [x, z, -y]);  // F -> U
const ROT_R2U = buildRotation((x, y, z) => [-y, x, z]);  // R -> U
const ROTATIONS = [ROT_ID, ROT_F2U, ROT_R2U];
// Rotate a facelet string by a rotation: rotated[j] = orig[i] where perm[i] = j.
function rotateFacelet(str, rot) {
  const out = new Array(54);
  for (let i = 0; i < 54; i++) out[rot.perm[i]] = str[i];
  return out.join('');
}
// Map a move from the rotated frame back to the original frame.
// A move on rotated face g = a move on original face invFaceMap[g], same power.
function unrotateMove(m, rot) {
  const f = (m / 3) | 0, p = m % 3;
  return rot.invFaceMap[f] * 3 + p;
}
function unrotateMoves(moves, rot) {
  return moves.map((m) => unrotateMove(m, rot));
}

// ---------- multi-view solver ----------
// Solve one cube across 6 views (3 axes x normal/inverse), sharing a node budget.
// Returns the shortest move array found, or null.
function solveCubeMultiView(c0, nodeBudget) {
  let best = null, bestLen = Infinity;
  const perView = Math.max(20000, Math.floor(nodeBudget / 6));
  for (let r = 0; r < ROTATIONS.length; r++) {
    const rot = ROTATIONS[r];
    const fstr = cubeToFacelet(c0);
    const rstr = rotateFacelet(fstr, rot);
    const rc = faceletToCube(rstr);
    if (!rc) continue;
    // view 1: rotated cube as-is
    const sol = solveTwoPhase(rc, perView);
    if (sol) {
      const back = unrotateMoves(sol, rot);
      if (back.length < bestLen) { bestLen = back.length; best = back; }
    }
    // view 2: inverse of the rotated cube (solution inverted back)
    const inv = inverseCube(rc);
    const solInv = solveTwoPhase(inv, perView);
    if (solInv) {
      const back = unrotateMoves(inverseMoves(solInv), rot);
      if (back.length < bestLen) { bestLen = back.length; best = back; }
    }
    if (bestLen <= 14) break; // can't do much better than par; save time
  }
  return best;
}

// ---------- main ----------
// Node budget per cube (tuned so 10 cubes + table build fit in the 60s wall).
// The budget is fixed work (node counts), never the clock, so two runs agree.
const NODES_PER_CUBE = 20000000;

function main() {
  const args = process.argv.slice(2);
  let inputDir = '/input', outputDir = '/output', nodesPerCube = NODES_PER_CUBE;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--input' && args[i + 1]) inputDir = args[++i];
    else if (args[i] === '--output' && args[i + 1]) outputDir = args[++i];
    else if (args[i] === '--nodes' && args[i + 1]) nodesPerCube = parseInt(args[++i], 10);
  }
  buildMoveTables();
  buildPruneTables();
  for (let n = 1; n <= 10; n++) {
    const id = 'i' + String(n).padStart(3, '0');
    const cubePath = path.join(inputDir, id, 'cube.txt');
    const outDir = path.join(outputDir, id);
    fs.mkdirSync(outDir, { recursive: true });
    const outPath = path.join(outDir, 'solution.txt');
    let facelet = '';
    try { facelet = fs.readFileSync(cubePath, 'utf8').trim(); } catch (e) { facelet = ''; }
    let moves = null;
    const cube = faceletToCube(facelet);
    if (cube) {
      moves = solveCubeMultiView(cube, nodesPerCube);
      if (!moves) moves = solveTwoPhase(cube, nodesPerCube * 3);
      if (!moves) moves = solveTwoPhase(cube, nodesPerCube * 10);
    }
    const text = moves ? moves.map(moveName).join(' ') : '';
    fs.writeFileSync(outPath, text + (text ? '\n' : ''), 'utf8');
  }
}

main();
