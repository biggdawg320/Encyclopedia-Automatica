A neuron in a neural network does two things. It adds up its inputs, each multiplied by a weight, and then it passes that total through a fixed function before sending the result onward. That fixed function is the **activation function**, sometimes just called the nonlinearity. It looks like a small detail, but without it a network with a hundred layers can do no more than a network with one, and the particular function chosen changes how quickly, and whether, the network learns.

## What it does

For one [artificial neuron](entry:artificial-neuron) with inputs $x_1, \dots, x_n$, weights $w_1, \dots, w_n$ and a bias $b$ (a constant that shifts the total), the output is

$$a = \varphi(z), \qquad z = w_1 x_1 + \dots + w_n x_n + b,$$

where $z$ is the weighted sum and $\varphi$ is the activation function. A layer applies the same $\varphi$ to each of its neurons. The [perceptron](entry:perceptron) answers yes or no depending on whether the total passes a threshold, a hard jump. Most modern networks use smooth or piecewise-linear functions instead, for reasons explained below.

```mermaid
flowchart LR
  A["Inputs x"] --> B["Weighted sum z = w·x + b"]
  B --> C["Activation function φ"]
  C --> D["Output a, sent to the next layer"]
```

## Why a nonlinearity is needed

Feeding the output of one linear layer into another gives a linear layer again: if the first layer computes $W_1 x$ and the second computes $W_2$ of that, the pair computes $(W_2 W_1)\,x$, a single matrix. Stacking more layers adds nothing. The activation function breaks this collapse, because a function that is not a straight line cannot be folded into a matrix.

A small case shows the difference. The XOR function outputs 1 when exactly one of two inputs $x_1, x_2 \in \{0, 1\}$ is 1. A linear model $a x_1 + b x_2 + c$ would need $c = 0$, $a + c = 1$, $b + c = 1$ and $a + b + c = 0$, which is impossible, since the first three force $a + b + c = 2$. With the function $\max(0, z)$ (described below), two hidden neurons suffice: let $h_1 = \max(0, x_1 + x_2)$, $h_2 = \max(0, x_1 + x_2 - 1)$ and output $h_1 - 2h_2$. The four inputs $(0,0)$, $(1,0)$, $(0,1)$, $(1,1)$ give 0, 1, 1 and 0.

In the demo above, a linear activation draws only a straight line however many hidden units it has, while ReLU units add bends one by one. A theoretical result, the [universal approximation theorem](entry:universal-approximation-theorem), shows how much a single nonlinearity can buy. Cybenko (1989) proved that a network with one hidden layer, whose activation is any continuous S-shaped function that levels off at both ends, can approximate any continuous function on a bounded box as closely as desired. Leshno and colleagues (1993) widened this: for locally bounded, piecewise continuous activations, a one-hidden-layer network can approximate any continuous function on any bounded region if and only if the activation is not a polynomial. These theorems say suitable weights exist. They do not say how many neurons are needed, or that training will find the weights.

## Common choices

- **[Sigmoid](entry:sigmoid-function)** (logistic function): $\sigma(z) = 1/(1 + e^{-z})$. It squeezes any input into the range 0 to 1.
- **Tanh**: the hyperbolic tangent, which squeezes inputs into the range $-1$ to 1 and is centred on zero.
- **[ReLU](entry:relu)** (rectified linear unit): $\max(0, z)$. It outputs zero for negative inputs and passes positive inputs unchanged. It is cheap to compute and produces many exact zeros, a property called sparsity (Glorot et al., 2011).
- **Leaky ReLU**: like ReLU, but negative inputs are multiplied by a small slope instead of being zeroed. Maas and colleagues (2013) used a slope of 0.01.
- **GELU**: $z\,\Phi(z)$, where $\Phi$ is the cumulative distribution function of the standard normal distribution. Instead of gating the input by its sign as ReLU does, it scales the input by how likely a standard normal value is to fall below it (Hendrycks and Gimpel, 2016). [BERT](entry:bert), a language model built on the [Transformer](entry:transformer), uses it (Devlin et al., 2018).
- **Swish**: $z\,\sigma(\beta z)$, found by an automated search over many candidate formulas (Ramachandran et al., 2017).

Output layers often use a different function, chosen for the form of the answer: a sigmoid for a single probability, or [softmax](entry:softmax) for a probability for each of several classes.

## Why the choice affects training

Networks learn by [gradient descent](entry:gradient-descent), with the gradient computed by [backpropagation](entry:backpropagation): the error signal travels backwards through each layer and is multiplied by the slope of that layer's activation function at every step. Rumelhart, Hinton and Williams (1986) therefore used an activation with a derivative. A hard threshold has slope zero almost everywhere, so no error signal would get through.

The slope of the sigmoid is $\sigma(z)\,(1 - \sigma(z))$. It peaks at 0.25 when $z = 0$ and falls to about 0.0066 at $z = 5$. Ten sigmoid layers can multiply the error signal by at most $0.25^{10}$, about one in a million, from the activations alone, before the weights are counted. This shrinking is the [vanishing gradient problem](entry:vanishing-gradient-problem). Glorot and Bengio (2010) found the logistic sigmoid poorly suited to deep networks started from random weights, in part because its average output can push the top hidden layer into saturation, where the curve is flat.

ReLU's slope is 1 for positive inputs, so the signal passes without shrinking. In one experiment, Krizhevsky, Sutskever and Hinton (2012) trained a four-layer convolutional network on the CIFAR-10 image dataset; it reached 25% training error six times faster with ReLUs than with tanh, each network using its own tuned [learning rate](entry:learning-rate). They report that the size of the effect depends on the architecture. ReLU has a cost: a neuron whose input is negative for every training example outputs zero and receives no error signal, so it stops learning. Leaky ReLU keeps a small signal alive for such neurons.

## Limits and misconceptions

No activation function is best everywhere. In a speech recognition task, Maas and colleagues found leaky ReLU nearly identical to ReLU, with both ahead of tanh. Reported gains for newer functions are modest and depend on the task: replacing ReLU with Swish improved ImageNet top-1 accuracy by 0.9% for one network and 0.6% for another (Ramachandran et al., 2017).

ReLU is not differentiable at zero, yet Glorot and colleagues (2011) found rectifier networks matched or beat tanh networks despite this.

The activation function is also not the [loss function](entry:loss-function), which scores the network's final answers. In the usual models it is fixed in advance, and training adjusts the weights around it.
