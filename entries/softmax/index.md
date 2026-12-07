A neural network that has to choose between several options, such as which digit is in an image or which word comes next in a sentence, usually ends by producing one raw score per option. These scores, called **logits**, can be any number: negative, huge, tiny. Softmax converts them into probabilities: every value between 0 and 1, all of them adding up to 1, with higher scores getting more of the share.

## How it works

For scores `z₁ … zₙ`, softmax gives option `i` the probability

```
softmax(z)ᵢ = exp(zᵢ) / (exp(z₁) + … + exp(zₙ))
```

Exponentiating makes every score positive, and dividing by the total makes them sum to one. Because the exponential grows so quickly, a score that is a few points ahead of the others ends up with most of the probability. That is where the name comes from: it is a smooth, "soft" version of picking the maximum.

Two useful properties follow:

- **Only differences matter.** Adding the same constant to every score leaves the probabilities unchanged. Implementations use this to subtract the largest score before exponentiating, which avoids overflow.
- **It's differentiable.** Small changes in the scores give small changes in the probabilities, so networks can be trained with [gradient descent](entry:gradient-descent). Softmax is almost always paired with the [cross-entropy](entry:cross-entropy) loss.

## Temperature

Dividing the scores by a number `T` before applying softmax changes how decisive it is:

- **T below 1** sharpens the distribution: the top option takes almost everything.
- **T above 1** flattens it: unlikely options get a real chance.
- **T close to 0** approaches always picking the single highest score.

Language models use this when generating text. A low [temperature](entry:temperature-sampling) gives predictable, repetitive output; a high one gives more varied and more error-prone output. Try it in the demo above.

## Where it appears

- The output layer of most classifiers, where it generalises [logistic regression](entry:logistic-regression) from two classes to many.
- Every [large language model](entry:large-language-model), to turn the final scores over its vocabulary into next-word probabilities.
- Inside the [attention mechanism](entry:attention-mechanism), where it turns query–key similarity scores into the weights used to mix information between words.

## Limits

Softmax always produces a confident-looking distribution, even for inputs unlike anything the network was trained on, so its probabilities are not a reliable measure of how much a model actually knows. Networks are often **overconfident**: the top probability is higher than the real chance of being right, and calibration techniques exist to correct for this.
