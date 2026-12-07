Picture scattering a thousand grains of sand along a one-metre ruler: they lie close together. Spread the same grains over a square metre and they thin out; fill a cubic metre and they are far apart. Each new direction, or **dimension**, multiplies the room available, so a fixed amount of data becomes sparser and sparser. The **curse of dimensionality** is the name for this and for a family of related surprises that make many methods slow, data-hungry or unreliable once a problem has dozens or hundreds of variables.

## Where the name comes from

The phrase is due to the applied mathematician Richard Bellman. In the preface to his 1957 book on [dynamic programming](entry:dynamic-programming) he used it for the computational difficulty of optimising over many variables at once: the number of cases to work through grows explosively as the number of variables describing a system grows. Statisticians and computer scientists later adopted the term for the trouble that high dimensions cause in data analysis.

## Intuition: space grows faster than data

Suppose each variable is split into 10 bins. One variable gives 10 cells, two give 100, and $d$ variables give $10^d$ cells. To have even a few examples in every cell, the amount of data has to grow exponentially with $d$. With a realistic number of examples, almost every cell is empty, and every point is far from every other.

This is where the picture of grains of sand breaks down. Sand is three-dimensional, but a data point describing a patient, an image or a word can have hundreds or thousands of coordinates, so the emptiness is far more extreme than anything in everyday space.

## A worked example: how big is a neighbourhood?

Methods such as [k-nearest neighbours](entry:k-nearest-neighbors) predict a value for a new point by looking at the training points closest to it. Take $n = 1000$ points scattered uniformly in a unit cube with $d$ dimensions, and ask how wide a small cube around a new point must be to hold its $k = 10$ nearest neighbours. The little cube has to contain a fraction $k/n$ of the volume, so its side length $\ell$ satisfies

$$
\ell^d \approx \frac{k}{n}, \qquad \ell \approx \left(\frac{k}{n}\right)^{1/d}.
$$

Here $\ell$ is the side of the neighbourhood, measured as a fraction of the side of the whole cube. In two dimensions $\ell \approx 0.1$, a genuinely local patch. In 10 dimensions $\ell \approx 0.63$; in 100 dimensions $\ell \approx 0.955$. The "neighbourhood" now spans almost the entire range of every variable, so the nearest neighbours are not near in any useful sense. Keeping $\ell = 0.1$ would require $n = k \cdot 10^d$ points, which is hopeless beyond a handful of dimensions.

## Distances stop telling points apart

A second, less obvious effect concerns distances. For two random points in a unit cube, every coordinate adds a small, independent amount to the squared distance between them, so the total grows with $d$ but its relative spread shrinks. In 1999 Kevin Beyer and colleagues proved that, under broad conditions that include independent, identically distributed coordinates, the ratio between the distance to the **farthest** point and the distance to the **nearest** point tends to 1 as the number of dimensions grows. Their experiments on real and synthetic data showed the contrast collapsing for as few as 10 to 15 dimensions. When nearest and farthest are almost equally far, a query for "the most similar item" returns something nearly arbitrary. Try it in the demo above.

Geometry adds more surprises. The ball that just fits inside a unit cube fills about 79% of a square and 52% of a cube, but its share shrinks towards zero as $d$ grows: in 10 dimensions it is about a quarter of one percent. Most of the volume of a high-dimensional ball also lies in a thin shell just under its surface: in 50 dimensions, more than 99% of it sits in the outer tenth of the radius.

## Where it bites

- **Statistics and model fitting.** With many variables and few samples, a model has room to fit noise, which leads to [overfitting](entry:overfitting). Testing many variables at once also raises the number of false positives.
- **Search and [clustering](entry:clustering).** Nearest-neighbour search, [k-means](entry:k-means) and other methods built on distances lose their footing when distances concentrate.
- **Numerical computation.** Grids for integration, simulation or dynamic programming need a number of points that grows exponentially with $d$, which is the problem Bellman first named.

## Limits and misconceptions

The curse is not a theorem that high-dimensional data are useless. Beyer and colleagues pointed out that nearest-neighbour search stays meaningful when the data form small, well-separated clusters and the query falls inside one, or when the data's **intrinsic dimension**, the number of directions in which they really vary, is much lower than the number of coordinates. This is why [dimensionality reduction](entry:dimensionality-reduction) methods like [principal component analysis](entry:principal-component-analysis) and learned [embeddings](entry:embedding) can help: they look for those few directions.

High dimensions also bring a **blessing of dimensionality**. The same concentration of measure that makes distances bunch together makes many high-dimensional datasets geometrically simple: random directions are nearly perpendicular, and each point of a large random sample can, with high probability, be separated from all the others by a single flat cut. Alexander Gorban, Ivan Tyukin and colleagues use such results to build fast, one-shot fixes for the errors of AI systems.
