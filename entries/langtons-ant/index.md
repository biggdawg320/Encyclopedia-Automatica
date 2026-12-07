Picture an ant on an infinite grid of white squares. At each step:

- On a **white** square, it turns 90° right, flips the square to black, and moves forward one square.
- On a **black** square, it turns 90° left, flips the square to white, and moves forward one square.

That's all. Christopher Langton described this "ant" in 1986 while studying artificial life, and it has become a classic example of how simple local rules can produce behaviour nobody can predict without simply running it.

## Three phases

1. **Simplicity.** For the first few hundred steps the ant makes small, often symmetric patterns.
2. **Chaos.** Then the pattern grows into an irregular blob with no obvious structure, for about ten thousand steps.
3. **Order.** Around step 10,000, the ant suddenly starts repeating a cycle of 104 steps that shifts it two squares diagonally each time. It builds a straight, endlessly repeating **highway** and walks off to infinity.

Watch all three in the demo above; the highway shows up right on schedule.

## What's known and what isn't

- Starting on an all-white grid, the highway appears after about 10,000 steps every time. The ant is deterministic, so this is just a fact about one computation.
- Starting from *any* finite pattern of black squares, every simulation ever run also ends in the highway. But nobody has proved that it always does. It is an open problem.
- What *is* proved, by the Cohen–Kong theorem, is that the ant's path is always unbounded: it can never stay trapped in a finite region forever.
- With suitable starting patterns, Langton's ant can simulate logic circuits, so it is capable of universal computation. This links it to undecidable questions like the [busy beaver](entry:busy-beaver) problem: some questions about its long-term behaviour may have no algorithmic answer.

## More colours

The rule generalises by giving each colour a turn direction and cycling through the colours. The classic ant is "RL". Rules such as "LLRR" grow symmetric shapes forever, others fill squares or triangles, and some never seem to settle at all. These multi-colour ants are a kind of two-dimensional Turing machine, close relatives of [cellular automata](entry:cellular-automaton) like [Conway's Game of Life](entry:conways-game-of-life).
