K-means is one of the simplest and most widely used ways to find groups in data that nobody has labelled. You choose how many groups you want, k, and the algorithm finds k centres and assigns every point to the nearest one.

## How it works

1. **Start:** place k centres somewhere, for example on k randomly chosen data points.
2. **Assign:** give every point to its nearest centre.
3. **Update:** move each centre to the average position of the points assigned to it.
4. Repeat steps 2 and 3 until nothing changes.

Each round can only lower the total squared distance between points and their centres, and there are finitely many ways to assign the points, so the algorithm always stops. Step through it in the demo above.

The method is usually credited to Stuart Lloyd, who described it at Bell Labs in 1957 for quantising signals, though his report wasn't published until 1982. James MacQueen gave it the name "k-means" in 1967.

## Its weaknesses

- **You have to pick k.** The algorithm will happily find five clusters in data that has two. Heuristics such as the "elbow" of the error curve or the silhouette score help, but there's no universal answer.
- **It finds a local optimum, not the best one.** Different starting centres can give different results. In practice it is run several times, or started with **k-means++**, which spreads the initial centres out.
- **It assumes round, similar-sized clusters.** Because it uses straight-line distance to a centre, it splits long, curved or nested shapes badly. Try drawing two concentric rings in the demo.
- **Scale matters.** A feature measured in metres and one in millimetres get very different weight, so data is usually standardised first.

## Where it's used

Colour quantisation (reducing an image to k colours), customer segmentation, compressing vectors in [embedding](entry:embedding) search systems, and as a quick first look at the structure of almost any dataset. It is a form of [unsupervised learning](entry:unsupervised-learning).
