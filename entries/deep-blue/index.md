Deep Blue was a chess-playing computer built by IBM Research. In May 1997 in New York it beat the world champion Garry Kasparov 3½–2½ over six games, the first time a computer had won a match against a reigning world champion under standard tournament time controls. It did not learn chess. It looked ahead through enormous numbers of continuations on 480 custom chips and scored the resulting positions with thousands of hand-tuned rules of thumb.

## The machine

The 1997 version, Deep Blue II, ran on an IBM RS/6000 SP supercomputer. Its designers, Murray Campbell, A. Joseph Hoane Jr. and Feng-hsiung Hsu, describe it in a 2002 paper:

- **30 general-purpose processors** (nodes), each with 1 GB of memory, in two tall towers. One tower is now in the Smithsonian's National Museum of American History.
- **480 chess chips**, 16 per node. Each, designed by Hsu, could examine 2 to 2.5 million positions a second.
- **Software** on the nodes that searched the first moves of each line and handed the last few moves to the chips.
- **An opening book** of about 4,000 positions, prepared mainly by the grandmaster Joel Benjamin, and databases covering every endgame with five or fewer pieces.

Each chip, of about 1.5 million transistors, held a move generator built as an 8×8 grid of logic mirroring the board, an evaluation unit, and a search controller. Chess knowledge in silicon was fast but rigid: the designers note that the hardware could not take new kinds of feature.

## How it chose a move

Deep Blue treated a game as a tree: the current position is the root, each legal move a branch leading to a new position. One move by one side is a ply. Deep Blue looked a fixed number of plies ahead, scored the positions it reached, and assumed that each side would always pick the move best for itself: the highest score when it was Deep Blue's turn, the lowest when it was the opponent's. This rule is called [minimax](entry:minimax).

Scoring every position is hopeless, so Deep Blue used [alpha-beta pruning](entry:alpha-beta-pruning): once one reply refutes a move, the search skips that move's other replies, because the move is already worse than an alternative. The answer is exactly the minimax answer. How much it saves depends on the order in which moves are tried. If every position has $b$ legal moves and the search is $d$ plies deep, plain minimax scores $b^d$ final positions. With the best move always tried first, alpha-beta scores only

$$b^{\lceil d/2 \rceil} + b^{\lfloor d/2 \rfloor} - 1,$$

where $\lceil\,\rceil$ and $\lfloor\,\rfloor$ round up and down. With 3 moves per position and a 4-ply search that is 17 positions instead of 81. The demo above runs both searches on a small tree.

The search was far from uniform. It extended forcing lines, such as a move much better than every alternative or a reply to a threat, by fractions of a ply. A three-minute search reached a full-width depth of about 12 plies on average, and on one test position the designers estimated that its deepest lines reached about 40 plies.

The score of a position was a sum of about 8,000 features: king safety, pawn structure, passed pawns, how open each file was for a rook, and so on. Most of their weights were set and adjusted by hand, with some help from automatic tuning tools.

## The matches

```mermaid
timeline
    1985 : ChipTest begun at Carnegie Mellon
    1988 : Deep Thought beats a grandmaster in a tournament
    1989 : Hsu and Campbell join IBM
    February 1996 : Kasparov beats Deep Blue 4-2
    May 1997 : Deep Blue beats Kasparov 3.5-2.5
```

The project began with ChipTest, which Hsu helped build as a graduate student at Carnegie Mellon University. Its successor, Deep Thought, was in 1988 the first machine to beat a grandmaster in tournament play. IBM hired Hsu and Campbell in 1989.

In February 1996 in Philadelphia, the first Deep Blue, with 216 chips, won the opening game against Kasparov, the first game a reigning world champion had lost to a computer at regular time controls. Kasparov then won three games and drew two, taking the match 4–2. For the rematch the team more than doubled the number of chips and redesigned the evaluation, raising the number of features from about 6,400 to about 8,000.

In 1997 Kasparov won game 1, Deep Blue game 2, and games 3 to 5 were drawn. On 11 May Kasparov resigned the sixth game after 19 moves. He later suggested that a human had helped the machine, pointing especially at game 2, where Deep Blue ignored a pawn Kasparov offered and played the positional moves 36.axb5 and 37.Be4, play he found too human. IBM said that people changed the program only between games, to fix bugs. It declined a rematch, dismantled Deep Blue, and released the machine's detailed logs only afterwards.

## What it showed, and what it didn't

The match showed that a machine could beat the best human chess player under tournament conditions, not that it understood chess as a grandmaster does. Deep Blue's knowledge was written by people, and it could play nothing but chess. Later game programs such as [AlphaGo](entry:alphago) learned how to score positions from data instead.

Its speed is often quoted as 200 million positions a second. The designers' own measurements are more varied: about 126 million on average over searches longer than a minute, close to 200 million in quiet positions, and 330 million at most. Running 480 chips in parallel also wasted power: the designers estimated that the full system achieved only 8 to 12% of the speed-up that perfect sharing of work among the chips would give.
