When a deep network learns, every layer's weights change at once, so the numbers each layer receives keep shifting. **Batch normalization**, often called batchnorm, steadies them. For each feature in a layer it subtracts the average and divides by the spread of that feature's values over the current *mini-batch*, the small group of training examples used for one step of [gradient descent](entry:gradient-descent). It then applies a learned rescaling. Sergey Ioffe and Christian Szegedy introduced it in 2015 and reported that it let an image classifier reach the same accuracy in far fewer training steps.

## How it works

Take one feature of a layer, such as a unit's weighted sum of its inputs before the [activation function](entry:activation-function). A mini-batch of $m$ examples gives $m$ values $x_1, \dots, x_m$ for it. During training the layer:

1. computes the mean, $\mu = \frac{1}{m}\sum_i x_i$.
2. computes the variance, $\sigma^2 = \frac{1}{m}\sum_i (x_i - \mu)^2$.
3. normalizes each value: $\hat x_i = (x_i - \mu)/\sqrt{\sigma^2 + \epsilon}$.
4. rescales: $y_i = \gamma\,\hat x_i + \beta$.

Here $\epsilon$ is a tiny constant (PyTorch's default is $10^{-5}$) that avoids dividing by zero when every value in the batch is equal. The scale $\gamma$ and shift $\beta$ are two numbers per feature, learned by [backpropagation](entry:backpropagation) along with the weights. They are there because plain normalization could limit what a layer can express: normalizing the inputs of a [sigmoid](entry:sigmoid-function), Ioffe and Szegedy note, would confine them to its nearly linear middle. With $\gamma = \sqrt{\sigma^2 + \epsilon}$ and $\beta = \mu$ the layer can undo the normalization completely, so the network decides how much of it to keep.

In the original paper the layer sits just before the nonlinearity, and the layer's own bias is dropped because $\beta$ plays its role. In a [convolutional neural network](entry:convolutional-neural-network) one mean and variance are computed per channel, over all examples and all image positions, with one $\gamma$ and one $\beta$ per channel.

At inference time there may be only one example, and its output should depend only on that example. The layer then uses fixed statistics gathered during training instead of batch statistics. The paper averages the batch means, and scales the average batch variance by $m/(m-1)$ to get an unbiased estimate. Implementations usually keep moving averages instead; in PyTorch the newest batch gets weight 0.1 by default. After training, normalizing with fixed statistics and then applying $\gamma$ and $\beta$ is a single linear transformation per feature.

## A worked example

Let one feature take the values 2, 4, 4 and 10 in a batch, and ignore $\epsilon$. The mean is 5 and the variance is $(9 + 1 + 1 + 25)/4 = 9$, so the standard deviation is 3. The normalized values are $-1$, $-\tfrac13$, $-\tfrac13$ and $\tfrac53$, which have mean 0 and variance 1. With $\gamma = 2$ and $\beta = 1$ the outputs are $-1$, $\tfrac13$, $\tfrac13$ and $\tfrac{13}{3}$, which have mean 1 and standard deviation 2. Multiplying all four inputs by 100 gives the same normalized values.

Now put the value 4 in a different batch: 4, 6, 8, 10. The mean is 7 and the variance is 5, so 4 becomes $-3/\sqrt5 \approx -1.34$, not $-\tfrac13$. During training, an example's output depends on which other examples share its batch. The demo above shows this, together with the effect that motivated the method: values pushed far from zero land on the flat ends of a sigmoid, where its slope is nearly zero (at most 0.25, at the centre, and about 0.0025 at an input of 6).

## Why it helps: a contested question

Ioffe and Szegedy's explanation was *internal covariate shift*: the distribution of a layer's inputs changes as earlier layers are trained. Layers must keep adapting, and with saturating nonlinearities such as the sigmoid, drifting inputs can sit where gradients vanish. In their experiments a version of their Inception network with sigmoid units and batch normalization reached 69.8% top-1 accuracy, while the sigmoid network without it stayed at chance level, about 1 in 1000. That batch-normalized network also had other changes, including a five times higher [learning rate](entry:learning-rate). The paper further reports that normalization allows higher learning rates and regularizes the model, so that [dropout](entry:dropout) could be removed or reduced; its abstract says dropout becomes unnecessary "in some cases".

Santurkar, Tsipras, Ilyas and Madry (2018) disputed the explanation. In a VGG-style network on CIFAR-10, they added random noise with a changing mean and variance after each batchnorm layer, deliberately destabilizing the distributions. Training still went nearly as well as with ordinary batchnorm, and better than without it. By their own measure, the change in a layer's gradient after earlier layers update, batchnorm networks often showed similar or higher shift than networks without it. They proposed instead that batchnorm makes the loss landscape smoother, so gradients are more predictive. Their theory covers a single batchnorm layer after one fully connected layer, with $\gamma$ and $\beta$ held fixed, and they found that normalizing by other norms smoothed similarly. Bjorck and colleagues (2018) argue that its main effect is to allow training with larger learning rates, which they link to faster convergence and better generalization. The sources opened here do not decide between these accounts.

## Guarantees and cost

During training, the normalized values $\hat x_i$ have mean exactly 0 and variance exactly $\sigma^2/(\sigma^2 + \epsilon)$. That is close to 1 only when $\sigma^2$ is much larger than $\epsilon$; it is 0.5 when $\sigma^2 = \epsilon$, and 0 for a batch whose values are all equal. After $\gamma$ and $\beta$ the outputs have mean $\beta$ and variance $\gamma^2\sigma^2/(\sigma^2 + \epsilon)$. These facts hold for the batch at hand, not for the data as a whole. If the weights $W$ of the preceding layer are multiplied by a positive constant, the sums $Wu$ are multiplied by it too and normalization removes it (ignoring $\epsilon$); Ioffe and Szegedy use this to argue that larger learning rates are safe. The original paper's evidence for faster training is experimental.

The cost is small: a few elementwise operations per value, two learned numbers per feature, and two stored running statistics per feature.

## Limits and variants

**Batch dependence.** With few examples per batch, the mean and variance are noisy. Wu and He (2018) report that error rises sharply as batches shrink, and that for ResNet-50 on ImageNet at batch size 2, group normalization had 10.6% lower error than batchnorm. Ioffe (2017) proposed *batch renormalization* for small or non-independent batches, blaming batchnorm's weakness there on layer inputs that depend on every example in the batch, and on activations that differ between training and inference.

**Other axes.** [Layer normalization](entry:layer-normalization) (Ba, Kiros and Hinton, 2016) takes its statistics over the units of one layer for a single example, so it does not depend on batch size, does the same computation at training and test time, and is easy to apply to [recurrent networks](entry:recurrent-neural-network). Group normalization normalizes groups of channels per example. Layer normalization is also the usual choice in [transformer](entry:transformer) models, which is general background knowledge not taken from the sources above.

**Misconceptions.** Batchnorm is not just standardizing the input data: it acts on values inside the network, feature by feature. Its outputs need not have zero mean and unit variance, because $\gamma$ and $\beta$ are learned. And "reduces internal covariate shift" is the original explanation, not an established mechanism.
