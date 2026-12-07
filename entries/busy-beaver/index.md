Imagine the simplest possible computer: a [Turing machine](entry:turing-machine) with an endless tape of cells, each blank (0) or marked (1), a head that reads one cell at a time, and a handful of internal states. Each rule says: "in state A, reading 0, write 1, move right, switch to state B". One special transition means *halt*.

Now ask: among all machines with *n* states that start on a blank tape and eventually halt, which one runs the longest? That maximum number of steps is the **busy beaver** number, BB(n). Tibor Radó defined it in 1962.

## The known values

| States | Longest run before halting |
|---|---|
| 1 | 1 step |
| 2 | 6 steps |
| 3 | 21 steps |
| 4 | 107 steps |
| 5 | 47,176,870 steps |
| 6 | unknown, and unimaginably large |

The value for 4 states was settled in 1983 by Allen Brady. The value for 5 states took four more decades: in 2024 an online collaboration called **bbchallenge** finished classifying every 5-state machine, and verified the proof in the Coq proof assistant. The champion that Heiner Marxen and Jürgen Buntrock found in 1989 runs 47,176,870 steps and leaves 4,098 ones on the tape. You can run it in the demo above.

For 6 states, machines are known that halt after a number of steps that can't be written down in ordinary notation: towers of exponents far beyond the number of atoms in the universe.

## Why it can't be computed

Finding BB(n) means looking at every n-state machine and deciding whether it ever halts. Those that halt quickly are easy. The hard part is proving that the others *never* halt, which in general is the [halting problem](entry:halting-problem), shown by Alan Turing to have no algorithmic solution.

In fact, if you knew BB(n), you could solve the halting problem for every n-state machine: run it for BB(n) steps, and if it hasn't stopped by then, it never will. So BB can't be computable. It also grows faster than **any** computable function: faster than exponentials, towers of exponentials, or anything you could write a program to calculate.

## Small machines, big questions

Some 6-state machines that haven't been classified behave like the [Collatz conjecture](entry:collatz-conjecture): to know whether they halt, you'd have to solve an open problem in number theory. And researchers have built machines with a few dozen to a few hundred states that halt if and only if famous conjectures are false: one for Goldbach's conjecture, and one that halts only if standard set theory is inconsistent. So at some small number of states, BB(n) becomes not just hard to find but impossible to prove within ordinary mathematics.
