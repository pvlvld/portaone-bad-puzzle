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
// Such a child reuses the parent's state in place; the others are priced all at once by one reverse
// shortest-path run, and only the survivors get their own copy of the state.
import fs from "fs";

const V = 100;
const TAU = V; // flow node closing the path: end t -> TAU, fixed unit TAU -> start
const NV = V + 1;

export const solve = (frags: string[]): string => {
    const E = frags.length;
    if (E === 0) return "";
    const head = (s: string) => (s.charCodeAt(0) - 48) * 10 + s.charCodeAt(1) - 48;
    const outStart = new Uint16Array(V + 1);
    const from = new Uint8Array(E);
    const to = new Uint8Array(E);
    const id = new Uint16Array(E); // edges are numbered by start vertex: out-edges of v = outStart[v]..outStart[v + 1]
    for (let i = 0; i < E; i++) outStart[head(frags[i]!) + 1]!++;
    let maxOut = 0;
    for (let v = 0; v < V; v++) {
        outStart[v + 1]! > maxOut && (maxOut = outStart[v + 1]!);
        outStart[v + 1]! += outStart[v]!;
    }
    {
        const c = outStart.slice();
        for (let i = 0; i < E; i++) {
            const s = frags[i]!;
            const e = c[head(s)]!++;
            id[e] = i;
            from[e] = head(s);
            to[e] = head(s.slice(-2));
        }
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
    const adjTo = new Uint8Array(NA); // aTo / aCost in adj order
    const adjCost = new Int8Array(NA);
    for (let a = 0; a < NA; a++) adjStart[aFrom[a]! + 1]!++;
    for (let v = 0; v < NV; v++) adjStart[v + 1]! += adjStart[v]!;
    {
        const c = adjStart.slice();
        for (let a = 0; a < NA; a++) {
            const k = c[aFrom[a]!]!++;
            adj[k] = a;
            adjTo[k] = aTo[a]!;
            adjCost[k] = aCost[a]!;
        }
    }

    // Per-depth state: residual caps, edges still in the subproblem, active vertex list ([0] = count).
    const MAXD = E + 2;
    const capD = Array.from({ length: MAXD }, () => new Int8Array(NA));
    const ex = new Int32Array(NV); // excess (in - out), shared: all zero between solves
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
    const ssp = (cap: Int8Array, vl: Uint8Array): number => {
        let delta = 0;
        const nvl = vl[0]!;
        for (;;) {
            let st = 0;
            for (let i = 0; i <= nvl; i++) {
                const u = i < nvl ? vl[i + 1]! : TAU;
                inQ[u] = 0;
                (ex[u]! > 0 && ((dist[u] = 0), (pred[u] = -1), (sq[st++] = u), (inQ[u] = 1))) || (dist[u] = 1 << 20);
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
                    const v = adjTo[k]!;
                    const nd = du + adjCost[k]!;
                    nd < dist[v]! &&
                        ((dist[v] = nd), (pred[v] = a), !inQ[v] && ((inQ[v] = 1), (sq[st] = v), (st = (st + 1) & 255)));
                }
            }
            let tgt = -1;
            let bd = 1 << 20;
            for (let i = 0; i <= nvl; i++) {
                const u = i < nvl ? vl[i + 1]! : TAU;
                ex[u]! < 0 && dist[u]! < bd && ((bd = dist[u]!), (tgt = u));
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
    const kill = (cap: Int8Array, act: Uint8Array, e: number): number => {
        act[e] = 0;
        const kept = cap[2 * e + 1] === 0;
        cap[2 * e] = 0;
        cap[2 * e + 1] = 0;
        if (!kept) return 0;
        ex[to[e]!]!--;
        ex[from[e]!]!++;
        return -1;
    };
    // Is everything still reachable from x? If prev (where we came from) is, nothing was lost:
    // any old path through the used edge continues from x anyway. Leaves marks for restrict().
    const intact = (act: Uint8Array, vl: Uint8Array, x: number, prev: number): boolean => {
        stamp++;
        mk[x] = stamp;
        q[0] = x;
        let qn = 1;
        for (let i = 0; i < qn; i++) {
            const u = q[i]!;
            for (let e = outStart[u]!; e < outStart[u + 1]!; e++) {
                const v = to[e]!;
                if (act[e] && mk[v] !== stamp) {
                    if (v === prev) return true;
                    mk[v] = stamp;
                    q[qn++] = v;
                }
            }
        }
        return qn === vl[0]!;
    };
    // Drop everything intact() did not mark.
    const restrict = (cap: Int8Array, act: Uint8Array, vl: Uint8Array): number => {
        const n = vl[0]!;
        let d = 0;
        let w = 0;
        for (let i = 1; i <= n; i++) {
            const v = vl[i]!;
            if (mk[v] === stamp) {
                vl[++w] = v;
                continue;
            }
            for (let e = outStart[v]!; e < outStart[v + 1]!; e++) {
                if (act[e]) {
                    if (forced[e]) return NaN;
                    d += kill(cap, act, e);
                }
            }
            const a = 2 * (E + v);
            cap[a ^ 1] === 1 && (ex[v]!++, ex[TAU]!--);
            cap[a] = 0;
            cap[a ^ 1] = 0;
        }
        vl[0] = w;
        return d;
    };

    let best = 0;
    const path = new Uint16Array(E);
    const bestPath = new Uint16Array(E);
    const kids = new Uint16Array(MAXD * maxOut);
    // dist[y] = cost of rerouting the start unit from y to x, for every y at once (SPFA on reversed arcs).
    const distTo = (cap: Int8Array, x: number) => {
        dist.fill(1 << 20);
        dist[x] = 0;
        sq[0] = x;
        let sh = 0;
        let st = 1;
        while (sh !== st) {
            const u = sq[sh]!;
            sh = (sh + 1) & 255;
            inQ[u] = 0;
            const du = dist[u]!;
            for (let k = adjStart[u]!, ke = adjStart[u + 1]!; k < ke; k++) {
                if (cap[adj[k]! ^ 1]! <= 0) continue;
                const v = adjTo[k]!;
                const nd = du - adjCost[k]!;
                nd < dist[v]! &&
                    ((dist[v] = nd), !inQ[v] && ((inQ[v] = 1), (sq[st] = v), (st = (st + 1) & 255)));
            }
        }
    };
    // State lives at level L; b = bound on edges still to come from x.
    const dfs = (x: number, len: number, L: number, b: number) => {
        if (len > best) {
            best = len;
            bestPath.set(path.subarray(0, len));
        }
        const cap = capD[L]!;
        const act = actD[L]!;
        const vl = vlD[L]!;
        const s0 = outStart[x]!;
        const s1 = outStart[x + 1]!;
        let nk = 0;
        // kept edges first: they follow the relaxation's optimum, so good trails are found early
        for (let e = s0; e < s1; e++) {
            if (!act[e]) continue;
            if (cap[2 * e + 1] !== 0) {
                nk++;
                continue;
            }
            if (len + b <= best) return;
            const y = to[e]!;
            path[len] = e;
            act[e] = 0;
            const ok = intact(act, vl, y, x);
            if (ok) {
                // flow minus this edge stays optimal, excess cancels out: go on in place, no copy
                const c = cap[2 * e]!;
                cap[2 * e] = 0;
                dfs(y, len + 1, L, b - 1);
                cap[2 * e] = c;
            } else child(x, y, e, len, L, b, ok);
            act[e] = 1;
        }
        if (nk === 0 || len + b <= best) return;
        distTo(cap, x);
        const base = len * maxOut;
        nk = 0;
        for (let e = s0; e < s1; e++) {
            act[e] && cap[2 * e + 1] !== 0 && len + 1 + b - dist[to[e]!]! > best && (kids[base + nk++] = e);
        }
        for (let i = 0; i < nk; i++) {
            const e = kids[base + i]!;
            const y = to[e]!;
            path[len] = e;
            act[e] = 0;
            child(x, y, e, len, L, b, intact(act, vl, y, x));
            act[e] = 1;
        }
    };
    // Slow path: the flow changes, so work on a copy. Marks from intact() are still valid here.
    const child = (x: number, y: number, e: number, len: number, L: number, b: number, ok: boolean) => {
        const cap = capD[L + 1]!;
        const act = actD[L + 1]!;
        const vl = vlD[L + 1]!;
        cap.set(capD[L]!);
        act.set(actD[L]!);
        vl.set(vlD[L]!);
        ex[x]!--;
        ex[y]!++; // move the fixed start unit TAU->x to TAU->y
        const kept = kill(cap, act, e);
        const r = ok ? 0 : restrict(cap, act, vl);
        let nb = b + kept + r;
        if (r === r && (kept === 0 || r !== 0)) nb += ssp(cap, vl);
        if (nb !== nb) ex.fill(0);
        else if (len + 1 + nb > best) dfs(y, len + 1, L + 1, nb);
    };
    // Root for start a. In-edges of a are forced: a trail from a that skips one could be extended by
    // prepending it, so no optimal trail starts at a while leaving an in-edge of a unused.
    // loose = skip that and the reachability cut.
    const rootBound = (a: number, loose: boolean): number => {
        const cap = capD[0]!;
        const act = actD[0]!;
        const vl = vlD[0]!;
        forced.fill(0);
        ex.fill(0);
        act.fill(1);
        for (let e = 0; e < E; e++) {
            !loose && to[e] === a && (forced[e] = 1);
            cap[2 * e] = forced[e]! ? 0 : 1;
            cap[2 * e + 1] = 0;
            ex[to[e]!]!++;
            ex[from[e]!]!--;
        }
        vl[0] = V;
        for (let v = 0; v < V; v++) {
            vl[v + 1] = v;
            cap[2 * (E + v)] = 1;
            cap[2 * (E + v) + 1] = 0;
        }
        ex[a]!++;
        ex[TAU]!--;
        const r = loose || intact(act, vl, a, -1) ? 0 : restrict(cap, act, vl);
        if (r !== r) return -1;
        const s = ssp(cap, vl);
        return s !== s ? -1 : E + r + s;
    };

    // One loose flow prices every start (reroute the start unit); the exact bound is computed only when it matters.
    const a0 = from[0]!;
    const u0 = rootBound(a0, true);
    distTo(capD[0]!, a0);
    const rb = new Int32Array(V).fill(-1);
    for (let v = 0; v < V; v++) outStart[v + 1]! > outStart[v]! && (rb[v] = u0 - dist[v]!);
    const exact = new Uint8Array(V);
    for (;;) {
        let a = 0;
        for (let v = 1; v < V; v++) (rb[v]! > rb[a]! || (rb[v] === rb[a] && exact[a]! > exact[v]!)) && (a = v);
        if (rb[a]! <= best) break;
        const b = rootBound(a, false);
        if (exact[a]) {
            dfs(a, 0, 0, b);
            rb[a] = -1;
        } else {
            exact[a] = 1;
            rb[a] = b;
        }
    }

    let result = frags[id[bestPath[0]!]!]!;
    for (let i = 1; i < best; i++) result += frags[id[bestPath[i]!]!]!.slice(2);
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
