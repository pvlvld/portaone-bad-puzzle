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
// Plain arrays on purpose: a solve is so short that just initializing typed arrays costs more than they save.
const zeros = (n: number): number[] => new Array<number>(n).fill(0);

export const solve = (frags: string[]): string => {
    const E = frags.length;
    if (E === 0) return "";
    // Arcs: 0..E-1 = fragments (worth 1), then V start arcs, then V end arcs (worth 0).
    // State of an arc: 0 = unused, 1 = used, 2 = banned, 3 = forced.
    const from = zeros(E + 2 * V);
    const to = zeros(E + 2 * V);
    const st0 = zeros(E + 2 * V);
    const ex = zeros(NV); // in - out, all zero between solves
    const real = zeros(V);
    const code = (s: string, i: number) => s.charCodeAt(i) * 10 + s.charCodeAt(i + 1) - 528;
    for (let e = 0; e < E; e++) {
        const u = (from[e] = code(frags[e]!, 0));
        const v = (to[e] = code(frags[e]!, frags[e]!.length - 2));
        st0[e] = real[u] = real[v] = 1;
        ex[v]!++;
        ex[u]!--;
    }
    // A longest trail uses every in-edge of its start and every out-edge of its end, else it could grow.
    // So it can only start where out >= in and only end where in >= out: no arcs for the rest.
    let NA = E;
    for (let v = 0; v < V; v++) {
        if (!real[v]) continue;
        if (ex[v]! <= 0) {
            from[NA] = SRC;
            to[NA++] = v;
        }
        if (ex[v]! >= 0) {
            from[NA] = v;
            to[NA++] = SNK;
        }
    }
    const outS = zeros(NV + 1);
    const inS = zeros(NV + 1);
    const outL = zeros(NA);
    const inL = zeros(NA);
    for (let a = 0; a < NA; a++) {
        outS[from[a]!]!++;
        inS[to[a]!]!++;
    }
    for (let v = 0; v < NV; v++) {
        outS[v + 1]! += outS[v]!;
        inS[v + 1]! += inS[v]!;
    }
    // fill each list from its end, which leaves outS / inS at the list starts
    for (let a = NA - 1; a >= 0; a--) {
        outL[--outS[from[a]!]!] = a;
        inL[--inS[to[a]!]!] = a;
    }

    const dist = zeros(NV);
    const pred = zeros(NV);
    const inQ = zeros(NV);
    const q = zeros(128);
    const comp = zeros(NV);

    // Successive shortest paths (SPFA) until no excess. b = value before, returns value after, -1 if infeasible.
    const ssp = (st: number[], b: number): number => {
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
            // Every arc of this shortest-path tree has reduced cost 0, so one search can serve several sinks,
            // as long as their paths share no arc and their source has excess left.
            let sent = false;
            for (let g = 0; g < NV; g++) {
                if (ex[g]! >= 0 || dist[g]! >= INF) continue;
                let v = g;
                let free = true;
                while (free && pred[v]! >= 0) {
                    const a = pred[v]!;
                    const fwd = to[a] === v;
                    free = st[a] === (fwd ? 0 : 1);
                    v = fwd ? from[a]! : to[a]!;
                }
                if (!free || ex[v]! <= 0) continue;
                ex[v]!--;
                ex[g]!++;
                b -= dist[g]!;
                sent = true;
                for (v = g; pred[v]! >= 0; ) {
                    const a = pred[v]!;
                    st[a]! ^= 1;
                    v = st[a] ? from[a]! : to[a]!;
                }
            }
            if (!sent) return -1;
        }
    };
    // Components of the used arcs: 1 = the trail, 2.. = detached cycles. Returns their number.
    const label = (st: number[]): number => {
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
    const force = (st: number[], a: number): number => {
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
    const stack: number[][] = [];
    // Looks for a trail of at least T fragments in subproblem stack[d], whose relaxation is worth b.
    const rec = (d: number, b: number, T: number) => {
        const st = stack[d]!;
        const ns = (stack[d + 1] ??= zeros(NA));
        while (b > best) {
            const c = label(st);
            if (c === 1) {
                best = b;
                bestSt = st.slice();
                return;
            }
            if (b < T) return;
            // detached component with the smallest cut
            const cutOut = zeros(c + 1);
            const cutIn = zeros(c + 1);
            const size = zeros(c + 1);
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
            const cut = comp.slice(); // rec() below relabels comp
            const side = cutOut[K]! <= cutIn[K]! ? from : to;
            // Case i: crossing arc i is used, crossing arcs before it are not.
            for (let a = 0; a < NA; a++) {
                if (st[a] !== 0 || cut[side[a]!] !== K || cut[from[a]!] === cut[to[a]!]) continue;
                for (let i = 0; i < NA; i++) ns[i] = st[i]!;
                let nb = b + force(ns, a);
                // Same rule: the start forces all its in-edges, the end all its out-edges.
                if (to[a] === SNK) {
                    for (let v = from[a]!, k = outS[v]!; k < outS[v + 1]!; k++) outL[k]! < E && (nb += force(ns, outL[k]!));
                } else if (from[a] === SRC) {
                    for (let v = to[a]!, k = inS[v]!; k < inS[v + 1]!; k++) inL[k]! < E && (nb += force(ns, inL[k]!));
                }
                if (nb === nb) nb = ssp(ns, nb);
                if (nb >= 0) rec(d + 1, nb, T);
                else ex.fill(0);
                if (best >= T) return;
                st[a] = 2;
            }
            // Last case: S is not visited. What remains is still optimal for what remains.
            for (let a = 0; a < NA; a++) (cut[from[a]!] === K || cut[to[a]!] === K) && (st[a] = 2);
            b -= size[K]!;
        }
    };
    // balance the fragments first, then add the start -> end unit
    let root = ssp(st0, E);
    ex[SRC] = 1;
    ex[SNK] = -1;
    root = ssp(st0, root);
    for (let T = root; best < T; T--) {
        stack[0] = st0.slice(0, NA);
        rec(0, root, T);
    }

    // Euler trail (Hierholzer) over the used fragments
    const ptr = outS.slice();
    let s0 = E;
    while (from[s0] !== SRC || !(bestSt[s0]! & 1)) s0++;
    const vs = [to[s0]!];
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
