// Longest fragment chain = longest trail (edge-simple path) in a digraph:
// vertex = 2-digit prefix/suffix (0..99), edge = fragment (first two digits -> last two digits).
//
// No path search at all. Relaxation: the largest edge set that is balanced (in = out) everywhere except
// at one start and one end. That is a min-cost flow. Its answer is one trail plus, maybe, detached cycles.
// No detached cycles: it is an Euler trail, so it is optimal for this subproblem.
// Otherwise take a detached cycle component S and branch on its cut. Either some edge crossing into
// (or out of) S is used, or S is not visited at all. Same idea as subtour elimination in TSP.
import fs from "fs";

const V = 100;
const SRC = V; // SRC -> v: trail starts at v
const SNK = V + 1; // v -> SNK: trail ends at v
const NV = V + 2;
const INF = 1 << 20;

export const solve = (frags: string[]): string => {
    const E = frags.length;
    if (E === 0) return "";
    // Arcs: 0..E-1 = fragments (worth 1), then V start arcs, then V end arcs (worth 0).
    // State of an arc: 0 = unused, 1 = used, 2 = banned, 3 = forced.
    const NA = E + 2 * V;
    const from = new Uint8Array(NA);
    const to = new Uint8Array(NA);
    const st0 = new Uint8Array(NA);
    const ex = new Int32Array(NV); // in - out, all zero between solves
    const real = new Uint8Array(V);
    const head = (s: string) => (s.charCodeAt(0) - 48) * 10 + s.charCodeAt(1) - 48;
    for (let e = 0; e < E; e++) {
        const u = (from[e] = head(frags[e]!));
        const v = (to[e] = head(frags[e]!.slice(-2)));
        st0[e] = real[u] = real[v] = 1;
        ex[v]!++;
        ex[u]!--;
    }
    for (let v = 0; v < V; v++) {
        from[E + v] = SRC;
        to[E + v] = from[E + V + v] = v;
        to[E + V + v] = SNK;
        if (!real[v]) st0[E + v] = st0[E + V + v] = 2;
    }
    ex[SRC]!++;
    ex[SNK]!--;
    const outS = new Uint16Array(NV + 1);
    const inS = new Uint16Array(NV + 1);
    const outL = new Uint16Array(NA);
    const inL = new Uint16Array(NA);
    for (let a = 0; a < NA; a++) {
        outS[from[a]! + 1]!++;
        inS[to[a]! + 1]!++;
    }
    for (let v = 0; v < NV; v++) {
        outS[v + 1]! += outS[v]!;
        inS[v + 1]! += inS[v]!;
    }
    {
        const o = outS.slice();
        const i = inS.slice();
        for (let a = 0; a < NA; a++) {
            outL[o[from[a]!]!++] = a;
            inL[i[to[a]!]!++] = a;
        }
    }

    const dist = new Int32Array(NV);
    const pred = new Int32Array(NV);
    const inQ = new Uint8Array(NV);
    const q = new Uint8Array(128);
    const comp = new Uint8Array(NV);

    // Successive shortest paths (SPFA) until no excess. b = value before, returns value after, -1 if infeasible.
    const ssp = (st: Uint8Array, b: number): number => {
        for (;;) {
            let h = 0;
            let t = 0;
            for (let v = 0; v < NV; v++) {
                dist[v] = INF;
                ex[v]! > 0 && ((dist[v] = 0), (pred[v] = -1), (q[t++] = v), (inQ[v] = 1));
            }
            if (t === 0) return b;
            while (h !== t) {
                const u = q[h]!;
                h = (h + 1) & 127;
                inQ[u] = 0;
                const d = dist[u]!;
                for (let k = outS[u]!, ke = outS[u + 1]!; k < ke; k++) {
                    const a = outL[k]!;
                    if (st[a] !== 0) continue;
                    const v = to[a]!;
                    const nd = a < E ? d - 1 : d;
                    nd < dist[v]! &&
                        ((dist[v] = nd), (pred[v] = a), !inQ[v] && ((inQ[v] = 1), (q[t] = v), (t = (t + 1) & 127)));
                }
                for (let k = inS[u]!, ke = inS[u + 1]!; k < ke; k++) {
                    const a = inL[k]!;
                    if (st[a] !== 1) continue;
                    const v = from[a]!;
                    const nd = a < E ? d + 1 : d;
                    nd < dist[v]! &&
                        ((dist[v] = nd), (pred[v] = a), !inQ[v] && ((inQ[v] = 1), (q[t] = v), (t = (t + 1) & 127)));
                }
            }
            let g = -1;
            let gd = INF;
            for (let v = 0; v < NV; v++) ex[v]! < 0 && dist[v]! < gd && ((gd = dist[v]!), (g = v));
            if (g < 0) return -1;
            b -= gd;
            let v = g;
            while (pred[v]! >= 0) {
                const a = pred[v]!;
                st[a]! ^= 1;
                v = st[a] ? from[a]! : to[a]!;
            }
            ex[v]!--;
            ex[g]!++;
        }
    };
    // Components of the used arcs: 1 = the trail, 2.. = detached cycles. Returns their number.
    const label = (st: Uint8Array): number => {
        comp.fill(0);
        let c = 0;
        for (let i = -1; i < V; i++) {
            const r = i < 0 ? SRC : i;
            if (comp[r]) continue;
            comp[r] = ++c;
            q[0] = r;
            let n = 1;
            let used = false;
            for (let j = 0; j < n; j++) {
                for (let k = outS[q[j]!]!, ke = outS[q[j]! + 1]!; k < ke; k++) {
                    const a = outL[k]!;
                    if (!(st[a]! & 1)) continue;
                    used = true;
                    const v = to[a]!;
                    !comp[v] && ((comp[v] = c), (q[n++] = v));
                }
            }
            if (!used) {
                comp[r] = 0;
                c--;
            }
        }
        return c;
    };
    // Force arc a in. Returns the number of fragments this adds, NaN if it is banned.
    const force = (st: Uint8Array, a: number): number => {
        const s = st[a]!;
        if (s === 2) return NaN;
        st[a] = 3;
        if (s !== 0) return 0;
        ex[to[a]!]!++;
        ex[from[a]!]!--;
        return a < E ? 1 : 0;
    };

    let best = 0;
    let bestSt = st0;
    const stack: Uint8Array[] = [];
    // Looks for a trail of at least T fragments in subproblem stack[d], whose relaxation is worth b.
    const rec = (d: number, b: number, T: number) => {
        const st = stack[d]!;
        const ns = (stack[d + 1] ??= new Uint8Array(NA));
        while (b > best) {
            const c = label(st);
            if (c === 1) {
                best = b;
                bestSt = st.slice();
                return;
            }
            if (b < T) return;
            // detached component with the smallest cut
            const cutOut = new Uint16Array(c + 1);
            const cutIn = new Uint16Array(c + 1);
            const size = new Uint16Array(c + 1);
            for (let a = 0; a < NA; a++) {
                if (st[a] === 2) continue;
                const u = comp[from[a]!]!;
                const v = comp[to[a]!]!;
                if (u === v) size[u]! += st[a]! & 1;
                else {
                    cutOut[u]!++;
                    cutIn[v]!++;
                }
            }
            let K = 2;
            for (let i = 3; i <= c; i++) {
                Math.min(cutOut[i]!, cutIn[i]!) < Math.min(cutOut[K]!, cutIn[K]!) && (K = i);
            }
            const inside = comp.map((x) => (x === K ? 1 : 0));
            const side = cutOut[K]! <= cutIn[K]! ? from : to;
            // Case i: crossing arc i is used, crossing arcs before it are not.
            for (let a = 0; a < NA; a++) {
                if (st[a] !== 0 || !inside[side[a]!] || inside[from[a]!] === inside[to[a]!]) continue;
                ns.set(st);
                let nb = b + force(ns, a);
                // A longest trail uses every in-edge of its start and every out-edge of its end, else it could grow.
                if (a >= E + V) {
                    for (let v = from[a]!, k = outS[v]!; k < outS[v + 1]!; k++) outL[k]! < E && (nb += force(ns, outL[k]!));
                } else if (a >= E) {
                    for (let v = to[a]!, k = inS[v]!; k < inS[v + 1]!; k++) inL[k]! < E && (nb += force(ns, inL[k]!));
                }
                if (nb === nb) nb = ssp(ns, nb);
                if (nb >= 0) rec(d + 1, nb, T);
                else ex.fill(0);
                if (best >= T) return;
                st[a] = 2;
            }
            // Last case: S is not visited. What remains is still optimal for what remains.
            for (let a = 0; a < NA; a++) (inside[from[a]!] || inside[to[a]!]) && (st[a] = 2);
            b -= size[K]!;
        }
    };
    const root = ssp(st0, E);
    for (let T = root; best < T; T--) {
        stack[0] = st0.slice();
        rec(0, root, T);
    }

    // Euler trail (Hierholzer) over the used fragments
    const ptr = outS.slice();
    let start = 0;
    while (!(bestSt[E + start]! & 1)) start++;
    const vs = [start];
    const es = [-1];
    const out: number[] = [];
    while (vs.length > 0) {
        const u = vs[vs.length - 1]!;
        const k = ptr[u]!++;
        if (k < outS[u + 1]!) {
            const e = outL[k]!;
            e < E && bestSt[e]! & 1 && (vs.push(to[e]!), es.push(e));
        } else {
            vs.pop();
            out.push(es.pop()!);
        }
    }
    // out is the trail backwards, the last item is the -1 of the start vertex
    let result = frags[out[best - 1]!]!;
    for (let i = best - 2; i >= 0; i--) result += frags[out[i]!]!.slice(2);
    return result;
};

if (import.meta.main) {
    const dataFile = process.argv[2];
    if (!dataFile) {
        console.error("Usage: bun BnB_cut_st.ts <data-file>");
        process.exit(1);
    }
    const data = fs.readFileSync(dataFile, "utf-8").trim().split(/\s+/);
    const start = performance.now();
    const result = solve(data);
    const end = performance.now();
    console.log(`Result: ${result}`);
    console.log(`Time: ${(end - start).toFixed(2)} ms`);
}
