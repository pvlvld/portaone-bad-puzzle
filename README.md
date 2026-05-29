# PortaOne Puzzle Solver

This repository contains my solution to the PortaOne "Become a Developer" program test task. The original assignment is in [TASK.md](TASK.md).

## Overview

- Finds the longest single-line numeric puzzle chain where adjacent fragments match on their first/last two digits.
- Implements recursive depth-first search (DFS) over a directed adjacency list.
- Uses a compact `BitSet` to track visited nodes, improving data locality so more fits in CPU cache and cutting runtime from about **9.5s** to **2.5s** on my runs.
- [Multithreaded version](workers.ts) using Node Workers.

## Running

1. Ensure Node.js v26+ is available.
2. Run that piece of the greatest software ever written:
    ```sh
    time node index.ts data.txt
    ```
    Multithreaded version:
    ```sh
    time node workers.ts data.txt
    ```
3. The solver prints the concatenated maximum chain and the elapsed time (excluding file read).

## How it works

- Builds a graph where an edge `a -> b` exists when the last two digits of `a` equal the first two digits of `b`.
- DFS explores all possible paths while the `BitSet` makes visited set go brrr.
- The best path is turned into the final number by overlapping the shared digits (as per example in the [task](TASK.md)).

## Benchmark

| Solution                                                                                        | Runtime            | Language         |
| ----------------------------------------------------------------------------------------------- | ------------------ | ---------------- |
| [@SolidSliper solution multithreaded](https://github.com/SolidSliper/BAD_2026_Kretsul)          | ~195ms             | C++              |
| [My ugly (inlined) multithreaded](inline_opt.ts)                                                | ~210ms             | JavaScript (Bun) |
| [My multithreaded](workers.ts)                                                                  | ~400ms             | JavaScript       |
| [@yaroslavpapka solution](https://github.com/yaroslavpapka/fragment_chain)                      | ~1000ms            | C++              |
| [My single threaded](index.ts)                                                                  | ~2000ms            | JavaScript       |
| [@SolidSniper solution singlethreaded](https://github.com/SolidSliper/BAD_2026_Kretsulindex.ts) | ~2100ms            | C++              |
| [@oddtO solution](https://github.com/oddtO/puzzle-solver)                                       | ~4600ms            | JavaScript       |
| [@demkom58 solution](https://github.com/demkom58/portaone-test-task/)                           | ~5000ms            | Java             |
| [@Alina978 solution](https://github.com/Alina9782/Digital-puzzle-solver)                        | ~11500ms           | JavaScript       |
| [@Viposha solution](https://github.com/Viposha/puzzle_task)                                     | ~171000ms          | Python           |
| [@bohdanbohiv solution](https://github.com/bohdanbohiv/portaone_bad_2025)                       | ~1410000ms (23.5m) | Python           |

**Setup:**

- **Kernel:** Linux 7.0.5-2-cachyos
- **CPU:** Ryzen 5 5600g @ 4.4GHz all cores
- **RAM:** DDR4 4133MHz CL18
- **Node:** v26.1.0
- **Bun:** v1.3.14
- **Python:** v3.14.2
- **Java:** openjdk 21.0.10 2026-01-20
- **C++:** clang version 21.1.6 | `-O3 -march=native`
