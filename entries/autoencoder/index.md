Describe a photograph over the phone in thirty words, then ask a friend to redraw it from those words alone. The drawing shows whether the thirty words kept what mattered. An **autoencoder** is a neural network that plays both parts. An encoder squeezes each input into a short list of numbers, called the code, and a decoder tries to rebuild the original input from the code alone. The network is trained to make the copy match the original, so the data supplies its own targets and no labels are needed. That makes autoencoders a standard tool for [unsupervised learning](entry:unsupervised-learning) and [dimensionality reduction](entry:dimensionality-reduction).

## How it works

The encoder $f$ turns an input $x$ (say, the 784 pixel intensities of a handwritten digit) into a code $h = f(x)$. The decoder $g$ turns the code into a reconstruction $\hat{x} = g(h)$. Training minimises a [loss function](entry:loss-function), commonly the average squared distance between each input and its reconstruction over $n$ training examples:

$$L = \frac{1}{n} \sum_{i=1}^{n} \lVert x_i - g(f(x_i)) \rVert^2$$

Here $\lVert \cdot \rVert$ is the length of a vector, so $L$ is small when the copies are close to the originals. The weights are adjusted by [gradient descent](entry:gradient-descent), with gradients from [backpropagation](entry:backpropagation), as in any other network.

```mermaid
flowchart LR
  X["Input x"] --> E["Encoder f"]
  E --> H["Code h (few numbers)"]
  H --> D["Decoder g"]
  D --> R["Reconstruction x̂, compared with x"]
```

Copying is easy unless something stands in the way. If the code is as large as the input or larger, even a linear encoder and decoder can learn to copy without learning anything useful about the data (Goodfellow et al., 2016). The simplest obstacle is a bottleneck, a code smaller than the input, which defines an undercomplete autoencoder. The network cannot keep every detail, so it keeps the ones that let it rebuild typical inputs best. A bottleneck is no guarantee, though: Goodfellow et al. (2016) warn that an encoder and decoder with too much capacity can learn to copy without learning anything useful, even when the code is small. Those numbers are a compact description of the data, a point in what is often called a [latent space](entry:latent-space).

## A worked example

Take points described by two numbers $(x_1, x_2)$ and force them through a code of one number. Let the encoder be $h = x_1 + 2x_2$ and the decoder $\hat{x} = (0.2h,\ 0.4h)$. The points $(1,2)$, $(2,4)$ and $(3,6)$ lie on the line $x_2 = 2x_1$. They get codes 5, 10 and 15 and decode to exactly the points they came from. The point $(2,1)$ is off the line. Its code is 4, which decodes to $(0.8, 1.6)$, a squared error of $1.2^2 + 0.6^2 = 1.8$. One number can describe position along the line and nothing else. The arithmetic here was worked out for this entry, not taken from a source.

That is also why a large error can flag an unusual input: a network trained on patterned data tends to rebuild similar data well and other data badly. The converse fails, though. The point $(100, 200)$ is far from the training points but lies on the same line, so this autoencoder rebuilds it with zero error: a small error does not show that an input is typical. Sakurada and Yairi (2014) scored spacecraft telemetry by reconstruction error and report that it outperformed linear PCA and kernel PCA in their tests.

## Autoencoders and PCA

Networks trained to reproduce their input go back to the 1980s (Goodfellow et al., 2016), and were once called auto-associative multilayer perceptrons (Bourlard and Kabil, 2022). Their best-known link is to [principal component analysis](entry:principal-component-analysis) (PCA), which finds the line or flat sheet that lies closest to the data. In the linear case, PCA is what an autoencoder learns. For a linear network trained on squared error, Baldi and Hornik (1989) showed that the minimum of the error corresponds to projecting the data onto the leading principal directions, and that every other critical point is a saddle point. The weights that achieve it are not unique (they can be rescaled without changing the output), and the best subspace itself is not unique if principal directions tie; both remarks are general background. Goodfellow et al. (2016) give the practical form: with a linear decoder and squared error, an undercomplete autoencoder learns to span the same subspace as PCA. Bourlard and Kamp (1988) showed that for a network with a single hidden layer, nonlinear hidden units are unnecessary, since the best weights can be found with linear algebra (singular value decomposition); Bourlard and Kabil (2022) describe this for a network with a linear output.

Beating PCA at the same code size therefore takes a decoder that bends, through [activation functions](entry:activation-function) that are not linear, and in practice nonlinear layers on both sides of the code. Hinton and Salakhutdinov (2006) trained deep autoencoders with several of them on each side. For MNIST digits, a 784-1000-500-250-30 network gave a 30-number code. The average squared error per image in their figure caption is 3.00 for the autoencoder and 13.87 for standard PCA with 30 components. They noted that gradient descent trains such networks well only if the starting weights are already near a good solution, and proposed pretraining one layer at a time to find them.

How much depth helps is debated. Bourlard and Kabil (2022) report that in their own experiments they never saw a significant gain over a shallow model, and conclude that beating PCA is hard, though possible. The demo above shows the clearest case: on points along a curve, linear units cannot beat the best straight line, while tanh units follow the curve.

## Variants that avoid plain copying

- **Sparse autoencoders** add a penalty on the code to the loss, and are typically used to learn features for another task such as [classification](entry:classification) (Goodfellow et al., 2016).
- **Denoising autoencoders** get a corrupted input and are trained to output the clean one. Vincent et al. (2008) set a fixed fraction of each input's components to zero, 10% to 40% depending on the task, and found that stacks of them usually classified images clearly better than stacks of plain autoencoders.
- **Contractive autoencoders** penalise how much the code changes when the input changes slightly (Goodfellow et al., 2016).
- **[Variational autoencoders](entry:variational-autoencoder)** make the encoder output a probability distribution over codes and train a lower bound on the data's likelihood, which combines a reconstruction term with a term pulling those distributions towards a chosen prior (Kingma and Welling, 2013). They can generate new examples.

## Where they are used

Autoencoders are used for dimensionality reduction and information retrieval, for example by turning documents into short binary codes for "semantic hashing" (Goodfellow et al., 2016). Hinton and Salakhutdinov (2006) reported that 10-number codes for newswire stories retrieved similar stories better than latent semantic analysis, a PCA-based method. In image generation, latent diffusion models run a [diffusion model](entry:diffusion-model) in the latent space of a pretrained autoencoder instead of on raw pixels, which the authors say reduces the computing cost (Rombach et al., 2022).

## Limits and misconceptions

A small reconstruction error does not make a code useful: a perfect copier would be useless, which is why the restraints above matter. An autoencoder is also not a general compressor like a zip file. It is lossy, learned for one kind of data, and meant to work only on inputs that resemble its training data (Goodfellow et al., 2016).

A plain autoencoder is trained only to reconstruct its own inputs, so nothing in its objective makes an arbitrary code decode to something realistic. This remark is general background knowledge, not a result from the cited papers. Variational autoencoders were designed with generation in mind.
