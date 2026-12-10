// Longest fragment chain = longest trail (edge-simple path) in a digraph:
// vertex = 2-digit prefix/suffix (0..99), edge = fragment (first two digits -> last two digits).
//
// Branch & bound over trails. Upper bound at a node (current vertex x, unused edges):
// the largest subgraph H of unused edges reachable from x that is balanced (in = out) everywhere
// except +1 out at x and +1 in at some end t. Every trail continuation is such an H, so |H| bounds it.
// |H| is a min-cost flow: keep all edges, then route the imbalance through "drop edge" arcs (cost 1).
// On this input the bound is 68 at the root vs optimum 67, so the tree is ~10k nodes instead of ~208M.
//
// The flow is warm-started from the parent: if the child edge was kept in the parent's optimal H,
// H minus that edge is optimal for the child (bound - 1, no augmentation needed).
import fs from "fs";

const V = 100;
const TAU = V; // flow node closing the path: end t -> TAU, fixed unit TAU -> start
const NV = V + 1;

export const solve = (frags: string[]): string => {
    const E = frags.length;
    if (E === 0) return "";
    const from = new Uint8Array(E);
    const to = new Uint8Array(E);
    for (let i = 0; i < E; i++) {
        const s = frags[i]!;
        const l = s.length;
        from[i] = (s.charCodeAt(0) - 48) * 10 + s.charCodeAt(1) - 48;
        to[i] = (s.charCodeAt(l - 2) - 48) * 10 + s.charCodeAt(l - 1) - 48;
    }
    const outStart = new Uint16Array(V + 1);
    const outList = new Uint16Array(E);
    for (let i = 0; i < E; i++) outStart[from[i]! + 1]!++;
    let maxOut = 0;
    for (let v = 0; v < V; v++) {
        if (outStart[v + 1]! > maxOut) maxOut = outStart[v + 1]!;
        outStart[v + 1]! += outStart[v]!;
    }
    {
        const c = outStart.slice();
        for (let i = 0; i < E; i++) outList[c[from[i]!]!++] = i;
    }

    // Static residual network. Edge e: arc 2e = drop e (to -> from, cost +1), arc 2e+1 = keep it again (cost -1).
    // Vertex v: arc 2(E+v) = trail ends at v (v -> TAU, cost 0), 2(E+v)+1 its reverse.
    const NA = 2 * (E + V);
    const aFrom = new Uint8Array(NA);
    const aTo = new Uint8Array(NA);
    const aCost = new Int8Array(NA);
    const setArc = (a: number, u: number, v: number, c: number) => {
        aFrom[a] = u;
        aTo[a] = v;
        aCost[a] = c;
        aFrom[a ^ 1] = v;
        aTo[a ^ 1] = u;
        aCost[a ^ 1] = -c;
    };
    for (let e = 0; e < E; e++) setArc(2 * e, to[e]!, from[e]!, 1);
    for (let v = 0; v < V; v++) setArc(2 * (E + v), v, TAU, 0);
    const adjStart = new Uint16Array(NV + 1);
    const adj = new Uint16Array(NA);
    for (let a = 0; a < NA; a++) adjStart[aFrom[a]! + 1]!++;
    for (let v = 0; v < NV; v++) adjStart[v + 1]! += adjStart[v]!;
    {
        const c = adjStart.slice();
        for (let a = 0; a < NA; a++) adj[c[aFrom[a]!]!++] = a;
    }

    // Per-depth state: residual caps, excess (in - out), edges still in the subproblem, active vertex list ([0] = count).
    const MAXD = E + 2;
    const capD = Array.from({ length: MAXD }, () => new Int8Array(NA));
    const exD = Array.from({ length: MAXD }, () => new Int32Array(NV));
    const actD = Array.from({ length: MAXD }, () => new Uint8Array(E));
    const vlD = Array.from({ length: MAXD }, () => new Uint8Array(V + 1));
    const forced = new Uint8Array(E);
    const dist = new Int32Array(NV);
    const pred = new Int32Array(NV);
    const inQ = new Uint8Array(NV);
    const sq = new Uint8Array(256);
    const mk = new Int32Array(V);
    const q = new Uint8Array(V);
    let stamp = 0;

    // Successive shortest paths (SPFA) until no excess. Returns change in kept-edge count, NaN if infeasible.
    const ssp = (cap: Int8Array, ex: Int32Array, vl: Uint8Array): number => {
        let delta = 0;
        const nvl = vl[0]!;
        for (;;) {
            let st = 0;
            for (let i = 0; i <= nvl; i++) {
                const u = i < nvl ? vl[i + 1]! : TAU;
                inQ[u] = 0;
                if (ex[u]! > 0) {
                    dist[u] = 0;
                    pred[u] = -1;
                    sq[st++] = u;
                    inQ[u] = 1;
                } else dist[u] = 1 << 20;
            }
            if (st === 0) return delta;
            let sh = 0;
            while (sh !== st) {
                const u = sq[sh]!;
                sh = (sh + 1) & 255;
                inQ[u] = 0;
                const du = dist[u]!;
                for (let k = adjStart[u]!, ke = adjStart[u + 1]!; k < ke; k++) {
                    const a = adj[k]!;
                    if (cap[a]! <= 0) continue;
                    const v = aTo[a]!;
                    const nd = du + aCost[a]!;
                    if (nd < dist[v]!) {
                        dist[v] = nd;
                        pred[v] = a;
                        if (!inQ[v]) {
                            inQ[v] = 1;
                            sq[st] = v;
                            st = (st + 1) & 255;
                        }
                    }
                }
            }
            let tgt = -1;
            let bd = 1 << 20;
            for (let i = 0; i <= nvl; i++) {
                const u = i < nvl ? vl[i + 1]! : TAU;
                if (ex[u]! < 0 && dist[u]! < bd) {
                    bd = dist[u]!;
                    tgt = u;
                }
            }
            if (tgt < 0) return NaN;
            let v = tgt;
            while (pred[v]! >= 0) {
                const a = pred[v]!;
                cap[a]!--;
                cap[a ^ 1]!++;
                v = aFrom[a]!;
            }
            ex[v]!--;
            ex[tgt]!++;
            delta -= bd;
        }
    };
    // Remove edge e from the subproblem. Returns -1 if it was kept (leaves an imbalance to route), else 0.
    const kill = (cap: Int8Array, ex: Int32Array, act: Uint8Array, e: number): number => {
        act[e] = 0;
        const kept = cap[2 * e + 1] === 0;
        cap[2 * e] = 0;
        cap[2 * e + 1] = 0;
        if (!kept) return 0;
        ex[to[e]!]!--;
        ex[from[e]!]!++;
        return -1;
    };
    // Drop everything no longer reachable from x. If prev (where we came from) is still reachable,
    // nothing was lost: any old path through the used edge continues from x anyway.
    const restrict = (
        cap: Int8Array,
        ex: Int32Array,
        act: Uint8Array,
        vl: Uint8Array,
        x: number,
        prev: number,
    ): number => {
        stamp++;
        mk[x] = stamp;
        q[0] = x;
        let qn = 1;
        for (let i = 0; i < qn; i++) {
            const u = q[i]!;
            for (let k = outStart[u]!; k < outStart[u + 1]!; k++) {
                const e = outList[k]!;
                const v = to[e]!;
                if (act[e] && mk[v] !== stamp) {
                    if (v === prev) return 0;
                    mk[v] = stamp;
                    q[qn++] = v;
                }
            }
        }
        const n = vl[0]!;
        if (qn === n) return 0;
        let d = 0;
        let w = 0;
        for (let i = 1; i <= n; i++) {
            const v = vl[i]!;
            if (mk[v] === stamp) {
                vl[++w] = v;
                continue;
            }
            for (let k = outStart[v]!; k < outStart[v + 1]!; k++) {
                const e = outList[k]!;
                if (act[e]) {
                    if (forced[e]) return NaN;
                    d += kill(cap, ex, act, e);
                }
            }
            const a = 2 * (E + v);
            if (cap[a ^ 1] === 1) {
                ex[v]!++;
                ex[TAU]!--;
            }
            cap[a] = 0;
            cap[a ^ 1] = 0;
        }
        vl[0] = w;
        return d;
    };

    let best = 0;
    const path = new Uint16Array(E);
    const bestPath = new Uint16Array(E);
    const val = new Int32Array(MAXD);
    const kids = new Uint16Array(MAXD * maxOut);
    const dfs = (x: number, len: number) => {
        if (len > best) {
            best = len;
            bestPath.set(path.subarray(0, len));
        }
        const cap = capD[len]!;
        const ex = exD[len]!;
        const act = actD[len]!;
        const vl = vlD[len]!;
        const b = val[len]!;
        const ccap = capD[len + 1]!;
        const cex = exD[len + 1]!;
        const cact = actD[len + 1]!;
        const cvl = vlD[len + 1]!;
        // kept edges first: they follow the relaxation's optimum, so good trails are found early
        const base = len * maxOut;
        let nk = 0;
        for (let k = outStart[x]!; k < outStart[x + 1]!; k++) {
            const e = outList[k]!;
            if (act[e] && cap[2 * e + 1] === 0) kids[base + nk++] = e;
        }
        const nKept = nk;
        for (let k = outStart[x]!; k < outStart[x + 1]!; k++) {
            const e = outList[k]!;
            if (act[e] && cap[2 * e + 1] !== 0) kids[base + nk++] = e;
        }
        for (let i = 0; i < nk; i++) {
            const e = kids[base + i]!;
            const y = to[e]!;
            ccap.set(cap);
            cex.set(ex);
            cact.set(act);
            cvl.set(vl);
            cex[x]!--;
            cex[y]!++; // move the fixed start unit TAU->x to TAU->y
            let nb = b + kill(ccap, cex, cact, e);
            const r = restrict(ccap, cex, cact, cvl, y, x);
            if (r !== r) continue;
            nb += r;
            if (i >= nKept || r !== 0) {
                const s = ssp(ccap, cex, cvl);
                if (s !== s) continue;
                nb += s;
            }
            if (len + 1 + nb <= best) continue;
            val[len + 1] = nb;
            path[len] = e;
            dfs(y, len + 1);
        }
    };
    // Root for start a. In-edges of a are forced: a trail from a that skips one could be extended by
    // prepending it, so no optimal trail starts at a while leaving an in-edge of a unused.
    const rootBound = (a: number): number => {
        const cap = capD[0]!;
        const ex = exD[0]!;
        const act = actD[0]!;
        const vl = vlD[0]!;
        forced.fill(0);
        ex.fill(0);
        act.fill(1);
        for (let e = 0; e < E; e++) {
            if (to[e] === a) forced[e] = 1;
            cap[2 * e] = forced[e]! ? 0 : 1;
            cap[2 * e + 1] = 0;
            ex[to[e]!]!++;
            ex[from[e]!]!--;
        }
        vl[0] = 0;
        for (let v = 0; v < V; v++) {
            vl[++vl[0]!] = v;
            cap[2 * (E + v)] = 1;
            cap[2 * (E + v) + 1] = 0;
        }
        ex[a]!++;
        ex[TAU]!--;
        const r = restrict(cap, ex, act, vl, a, -1);
        if (r !== r) return -1;
        const s = ssp(cap, ex, vl);
        return s !== s ? -1 : E + r + s;
    };

    const starts: number[] = [];
    for (let v = 0; v < V; v++) if (outStart[v + 1]! > outStart[v]!) starts.push(v);
    const rb = new Int32Array(V);
    for (const a of starts) rb[a] = rootBound(a);
    starts.sort((p, r) => rb[r]! - rb[p]!);
    for (const a of starts) {
        if (rb[a]! <= best) break;
        rootBound(a); // rebuild depth-0 state for a
        val[0] = rb[a]!;
        dfs(a, 0);
    }

    let result = frags[bestPath[0]!]!;
    for (let i = 1; i < best; i++) result += frags[bestPath[i]!]!.slice(2);
    return result;
};

if (import.meta.main) {
    const dataFile = process.argv[2];
    if (!dataFile) {
        console.error("Usage: bun DFS_BnB_st.ts <data-file>");
        process.exit(1);
    }
    const data = fs.readFileSync(dataFile, "utf-8").split("\n");
    const start = performance.now();
    const result = solve(data);
    const end = performance.now();
    console.log(`Result: ${result}`);
    console.log(`Time: ${(end - start).toFixed(2)} ms`);
}
