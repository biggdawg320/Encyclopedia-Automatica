In 1924, Stefan Banach and Alfred Tarski proved something that sounds like a magic trick, or a mistake. Take a solid ball. Cut it into finitely many pieces. Move the pieces around using only rotations and shifts: no stretching, bending or adding anything. Put them back together, and you have **two** solid balls, each exactly the same size as the one you started with.

It isn't a mistake. It is a theorem, and five pieces are enough (Raphael Robinson showed in 1947 that five is the minimum). The resolution is that the pieces are nothing like anything you could cut with a knife.

## What a "piece" means here

The pieces are sets of points so scattered and intricate that they have **no well-defined volume**. They are called non-measurable sets. Volume behaves sensibly for every shape you can describe, but not for these: if each piece had a volume, the volumes would have to add up to both one ball and two balls at once. Because the pieces have no volume at all, there is no contradiction, only a violation of intuition.

You can't build such pieces explicitly. Their existence follows from the [axiom of choice](entry:axiom-of-choice), a principle of set theory that says you can always pick one element from each of infinitely many non-empty sets, even when there's no rule for which one to pick. Without the axiom of choice, the paradox can't be proved.

## How the trick works

The core of the proof lives in rotations, not in the ball. Two rotations of a sphere, by suitable irrational angles about different axes, generate a group of motions in which no combination of moves ever accidentally undoes itself. This group, the **free group on two generators**, has a strange self-similarity: it can be split into pieces that, after shifting a couple of them, make up two complete copies of the whole group.

Applying that group to the points of a sphere transfers the self-similarity to the sphere itself, and the axiom of choice is used to pick one point from each orbit to anchor the construction. A little extra work handles the centre of the ball and a few awkward points.

## Why it doesn't happen in two dimensions

The trick needs two independent rotations that can't undo each other. Rotations of a flat plane all commute, so no such free group exists among them, and in two dimensions you can't double a disc this way. (Felix Hausdorff found the first paradox of this kind, on the sphere, in 1914.) But the plane has surprises of its own: in 1990, Miklós Laczkovich proved that a disc can be cut into finitely many pieces and rearranged, using only shifts, into a square of the same area.

## What it tells us

The paradox isn't a fact about physical objects, which are made of atoms and can't be cut into non-measurable sets. It is a precise statement about what the axioms of mathematics allow, and a reason mathematicians are careful about when volume and measure make sense. Some take it as an argument against the axiom of choice; most accept the axiom because it makes so much of the rest of mathematics work, and treat Banach–Tarski as the price.
