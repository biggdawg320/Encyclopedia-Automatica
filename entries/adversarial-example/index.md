An adversarial example is an input changed, usually by a very small amount, so that a machine-learning model gets it wrong. A faint pattern added to a panda photo made an image classifier call it a gibbon with 99.3% confidence, though to any person it still looked like a panda. Such inputs show that an accurate model can be fragile in ways nobody tests, and an attacker can exploit that on purpose.

## Intuition

Picture a vote among 150,528 tiny voters, one for each number in a 224 × 224 colour photo. Each leans very slightly toward "panda" or "gibbon". Changing every voter's lean at random mostly cancels out. Pushing every voter a little toward "gibbon" makes the small shifts add up to a landslide. An adversarial perturbation is that coordinated push.

This is a sketch: a deep network gives no pixel a fixed vote, and the best push depends on the image. Spaces with so many dimensions also defy everyday intuition (see the [curse of dimensionality](entry:curse-of-dimensionality)).

## Definition

Let $f$ be a classifier and $x$ an input with true label $y$ that $f$ classifies correctly. An adversarial example is an input $x' = x + \delta$ with

$$
\lVert \delta \rVert_p \le \varepsilon \quad\text{and}\quad f(x') \ne y.
$$

Here $\delta$ is the perturbation, $\lVert \delta \rVert_p$ its size (for $p = \infty$, the largest change to any one number; for $p = 2$, the ordinary length) and $\varepsilon$ a small budget, chosen so that a person would still see label $y$. A *targeted* attack demands more: $f(x')$ must equal a chosen label $t$. The size limit is only a stand-in for "looks the same to a person", which is hard to define.

Szegedy and colleagues coined the term in 2013. Biggio and colleagues had that year attacked [support vector machines](entry:support-vector-machine) and neural networks with gradients.

## How they are made

Training lowers a [loss function](entry:loss-function) by [gradient descent](entry:gradient-descent), using gradients from [backpropagation](entry:backpropagation). An attacker swaps the roles: the weights stay fixed and the input changes to raise the loss. The **fast gradient sign method** takes one step,

$$
x' = x + \varepsilon \, \operatorname{sign}\big(\nabla_x J(\theta, x, y)\big),
$$

where $J$ is the loss, $\theta$ the weights, $\nabla_x J$ the gradient of the loss with respect to the input, and $\operatorname{sign}$ turns each entry into $+1$ or $-1$, so every input number moves by exactly $\varepsilon$. Repeating smaller steps, each followed by a pull back into the allowed region, gives **projected gradient descent**, a stronger attack. Examples made for one model often fool others, so an attacker without the gradient can craft them on a substitute trained on the target's answers.

## An example

Goodfellow and colleagues applied the fast gradient sign method to GoogLeNet. A panda photo it labelled "panda" with 57.7% [softmax](entry:softmax) probability became a "gibbon" at 99.3% after every pixel moved by $\varepsilon = 0.007$, about the smallest step an 8-bit image can record.

A linear model shows why so little is enough. Let the score be $\sum_i w_i x_i$ over $n$ inputs, as in a [perceptron](entry:perceptron), with the label flipping when it falls below zero. Moving every input by $\varepsilon$ against the sign of its weight lowers the score by $\varepsilon \sum_i \lvert w_i \rvert$, which is $\varepsilon m n$ if the weights have typical size $m$. Moving each input up or down at random shifts the score by only about $\varepsilon m \sqrt{n}$, because the pushes partly cancel. With $n = 10{,}000$ pixels, $m = 1$ and $\varepsilon = 0.01$ (one percent of the brightness range), the aimed push shifts the score by $100$ and the random one by only about $1$. The demo above reproduces this on a toy classifier: set it to 100 × 100 pixels and $\varepsilon = 0.01$.

## Why they exist

Early explanations blamed [overfitting](entry:overfitting) or the extreme nonlinearity of deep networks. Goodfellow and colleagues argued that neither is needed: nearly linear behaviour in many dimensions suffices, as the calculation above shows. Ilyas and colleagues later put the cause in the data: images contain real patterns that predict the label but are brittle and meaningless to people, and accurate models use them. Models trained only on images nudged toward a random class, and labelled with it, still classified genuine test images well above chance. The authors posit this explanation and support it with experiments.

## Beyond the lab

Kurakin and colleagues printed adversarial photos and photographed them with a phone; many still fooled an ImageNet photo classifier. Eykholt and colleagues put stickers on a real stop sign and made a road-sign classifier misread it as a chosen wrong sign in 84.8% of video frames from a moving vehicle. Text is vulnerable too: Zou and colleagues found automatically generated suffixes that made public chatbots built on [large language models](entry:large-language-model) comply with requests they would otherwise refuse.

## Defences and limits

**Adversarial training**, the best-known defence, attacks the training examples as training goes on and teaches the correct label for each attacked version. A gap remains: on test photos from the CIFAR-10 benchmark, Madry and colleagues' robust network classified 45.8% of attacked images correctly, against 87.3% of unattacked ones. Many other defences failed: Athalye, Carlini and Wagner found that seven of nine presented at a 2018 conference relied on "obfuscated gradients", which only made gradient-following attacks seem to fail, and broke six completely and one partly.

Common misconceptions:

- **It is not random noise.** Random changes of the same size usually leave the answer alone; the push must be aimed.
- **It is not only a neural-network flaw.** Support vector machines and even linear models are fooled too: a softmax regression on handwritten digits misclassified 99.9% of altered test images.
- **It is not a coding bug.** The model does what training made it do; ordinary tests never probe the worst case.
