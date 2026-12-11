# PortaOne Puzzle Solver

This repository contains my solutions to the PortaOne "Become a Developer" program test task (the original assignment is in [TASK.md](TASK.md)), and a benchmark that compares them with solutions from other contestants, all run on the same input.

## Hall of Fame

All solutions were measured the same way: a timer was added to each solution's code, so file reading is excluded from the runtime.

| Solution                                                                             | Runtime            | Language         | Multithreaded |
| ------------------------------------------------------------------------------------ | ------------------ | ---------------- | ------------- |
| [Me & Claude \| DFS + branch and bound](DFS_BnB_st.ts)                               | ~14ms              | JavaScript (Bun) | —             |
| [@SolidSliper](https://github.com/SolidSliper/BAD_2026_Kretsul)                      | ~160ms             | C++              | ✓             |
| [My ugly (inlined)](DFS_inline_mt.ts)                                                | ~185ms             | JavaScript (Bun) | ✓             |
| [My DFS](DFS_mt.ts)                                                                  | ~350ms             | JavaScript (Bun) | ✓             |
| [@Dishumt](https://github.com/Dishumt/PortaOne_EnteryTask)                           | ~400ms             | C                | —             |
| [@kyryllokyrychenko (AI)](https://github.com/kyryllokyrychenko/Task-Puzle)           | ~620ms             | C++              | ✓             |
| [@yaroslavpapka](https://github.com/yaroslavpapka/fragment_chain)                    | ~1000ms            | C++              | —             |
| [@yaroslavaparulia](https://github.com/yaroslavaparulia/puzzle-task)                 | ~1040ms            | C++              | —             |
| [@Xenopus19](https://github.com/Xenopus19/becomeADeveloperTest)                      | ~1820ms            | JavaScript (Bun) | —             |
| [My DFS](DFS_st.ts)                                                                  | ~1970ms            | JavaScript (Bun) | —             |
| [@SolidSliper](https://github.com/SolidSliper/BAD_2026_Kretsul/blob/main/serial.cpp) | ~2050ms            | C++              | —             |
| [@IvanGodPro24](https://github.com/IvanGodPro24/puzzle_task)                         | ~2130ms            | JavaScript (Bun) | —             |
| [@stanislavzhukk](https://github.com/stanislavzhukk/PuzzleTst)                       | ~2240ms            | C#               | —             |
| [@ANDRIYTS1234](https://github.com/ANDRIYTS1234/portaone-puzzle)                     | ~2550ms            | JavaScript (Bun) | —             |
| [@SpiritSpiritovich (AI)](https://github.com/SpiritSpiritovich/BaD_Puzzle)           | ~3280ms            | C++              | —             |
| [@JustSashaUP (AI)](https://github.com/JustSashaUP/quiz-BaD2026)                     | ~3400ms            | Java             | —             |
| [@erxson (AI)](https://github.com/erxson/bad-puzzle-solution)                        | ~3650ms            | Java             | —             |
| [@oddtO](https://github.com/oddtO/puzzle-solver)                                     | ~4070ms            | JavaScript (Bun) | —             |
| [@demkom58](https://github.com/demkom58/portaone-test-task/)                         | ~5000ms            | Java             | —             |
| [@Alina9782](https://github.com/Alina9782/Digital-puzzle-solver)                     | ~10800ms           | JavaScript (Bun) | —             |
| [@qanick1337](https://github.com/qanick1337/puzzle-task)                             | ~11550ms           | Python           | —             |
| [@ArtemRomaniuk](https://github.com/ArtemRomaniuk/BaD-2026-puzzle)                   | ~15700ms           | JavaScript (Bun) | —             |
| [@anzbetta](https://github.com/anzbetta/Solver-calculator)                           | ~21700ms           | JavaScript (Bun) | —             |
| [@8KOHAN](https://github.com/8KOHAN/test-tasks/tree/main/portaone_puzzle_task)       | ~25700ms           | Python           | —             |
| [@VrenTati](https://github.com/VrenTati/PuzzleSolver)                                | ~42000ms           | Java             | —             |
| [@diffary (AI)](https://github.com/diffary/puzzle)                                   | ~44000ms           | Python           | —             |
| [@tare4ai](https://github.com/tare4ai/PortaOneTest)                                  | ~53800ms           | Python           | —             |
| [@Viposha](https://github.com/Viposha/puzzle_task)                                   | ~171000ms          | Python           | —             |
| [@TymofiiZuren](https://github.com/TymofiiZuren/puzzle-solver)                       | ~425000ms (7.1m)   | Python           | —             |
| [@bohdanbohiv](https://github.com/bohdanbohiv/portaone_bad_2025)                     | ~1410000ms (23.5m) | Python           | —             |

## Running

1. Ensure Bun is available (benchmarked on v1.5.0).
2. Run that piece of the greatest software ever written:
    ```sh
    bun DFS_st.ts data.txt
    ```
    DFS + branch and bound version, the fastest one in the Hall of Fame atm (~14ms):
    ```sh
    bun DFS_BnB_st.ts data.txt
    ```
    Multithreaded version:
    ```sh
    bun DFS_inline_mt.ts data.txt
    ```
3. The solver prints the concatenated maximum chain and the elapsed time (excluding file read).

## How it works

- Builds a graph where an edge `a -> b` exists when the last two digits of `a` equal the first two digits of `b`.
- DFS explores all possible paths while the `BitSet` makes visited set go brrr.
- The best path is turned into the final number by overlapping the shared digits (as per example in the [task](TASK.md)).

### Branch & bound version

The DFS versions enumerate every maximal chain: 208M recursive calls and 50M complete chains.
At ~7.5 ns per call that's ~1.5s on one thread, and even at 1 ns per call it couldn't go below ~200ms.
The number of calls is the problem, not their cost. [DFS_BnB_st.ts](DFS_BnB_st.ts) is still a DFS, but it skips subtrees that cannot
beat the best chain found so far (branch & bound).

- **Graph model.** Vertex = 2-digit code (00–99), edge = fragment. The task becomes the
  _longest trail_ problem: a path that never reuses an edge. It is NP-hard, so pruning is the only lever.
- **Upper bound.** Any continuation of the chain is a set of unused edges, reachable from the current
  vertex, with in = out at every vertex except the start (+1 out) and the end (+1 in). The largest
  such set, ignoring edge order, bounds the remaining length. It is a _maximum balanced (Eulerian)
  subgraph_, solved exactly as a _min-cost circulation_ (successive shortest paths + SPFA).
  On this input the bound is 68 at the root vs the real answer 67.
- **Warm start.** Each child reuses its parent's flow. If the edge just taken was in the parent's
  optimal subgraph, the child's bound is the parent's minus 1 with no recomputation (99.9% of nodes).
- **Dominance.** An optimal chain uses every fragment that ends in its first two digits, otherwise
  the chain could be extended at the front. These edges are forced, which rules out 96 of 97
  start codes before the search starts.
- **Ordering.** Edges kept by the flow are tried first, so the 67-long chain is found early.

Result: ~10.7k DFS nodes instead of 208M. Each node costs ~130x more, but there are ~20,000x
fewer of them. Trade-off: the worst case is still exponential. On an input where the bound is
loose (many cycles the chain can't actually link) it degrades to a slower exhaustive search.

Weaker bounds were measured and did not pay off. Counting reachable edges gave 18M nodes, and
Σ min(in, out) per SCC gave 2M nodes and was still slower than plain DFS. Pruning only helps
when the bound is close to the real answer.

**Setup:**

- **Kernel:** Linux 7.3.7-2-cachyos
- **CPU:** Ryzen 7 5700X, performance power profile (boost up to ~4.7GHz)
- **RAM:** DDR4 3600MHz
- **Bun:** v1.5.0 (all JavaScript/TypeScript entries)
- **Python:** v3.14.10
- **Java:** openjdk 21.0.13
- **C / C++:** clang version 23.1.5 | `-O3 -march=native`
- **C#:** .NET 10.0.405, Release build
