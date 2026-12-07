Take any positive whole number. If it is even, divide it by two. If it is odd, multiply it by three and add one. Do the same to the result, and keep going. The **Collatz conjecture** says that no matter where you start, you always reach 1 eventually (after which you loop 1 → 4 → 2 → 1 forever).

Lothar Collatz posed it in 1937. It is also called the 3x + 1 problem, and it is perhaps the simplest-to-state unsolved problem in mathematics. Paul Erdős reportedly said that "mathematics may not be ready for such problems".

## Hailstone numbers

The paths are wildly irregular, rising and falling like hailstones in a cloud before they finally drop. Starting from 6 takes 8 steps: 6, 3, 10, 5, 16, 8, 4, 2, 1. Starting from 27, a number just one less than 28, takes **111 steps** and climbs as high as 9,232 before coming down. Neighbouring numbers can behave completely differently, which is part of what makes the problem so hard. Try a few in the demo above.

## Why it's plausible

A rough heuristic: half of all numbers are even and get halved; the odd ones get multiplied by about 3 and then, being even, halved at least once. Averaged out, each odd step multiplies the number by about 3/4, so trajectories should drift downward. But "on average" isn't a proof: the conjecture needs *every* starting number to come down, and a single number that climbed forever, or a single loop that avoided 1, would break it.

## What is known

- Every starting number up to about 2.95 × 10²⁰ has been checked by computer, and all of them reach 1.
- Any cycle other than 1 → 4 → 2 → 1 would have to be extremely long, with many billions of steps.
- In 2019, Terence Tao proved that *almost all* starting numbers (in a precise, density-based sense) eventually reach values that are almost bounded. It is one of the strongest results so far, and still falls short of the full conjecture.
- John Conway showed in 1972 that a natural generalisation of the problem is undecidable: no algorithm can settle every question of that kind. This doesn't mean the original conjecture is undecidable, but it hints at why it resists ordinary methods, and connects it to the [halting problem](entry:halting-problem) and the [busy beaver](entry:busy-beaver).

## A warning

The problem is famous for consuming the time of talented people for little reward. Many "proofs" circulate online; none has been accepted.
