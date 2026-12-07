A model overfits when it memorises its training data instead of learning the pattern behind it. It scores beautifully on the examples it was trained on and badly on new ones, which is the opposite of what anyone wants from it.

## An example

Suppose the true relationship is a smooth curve, and you have ten measurements of it, each with a little random noise. A straight line can't follow the curve: it **underfits**. A gentle curve of the right shape captures the trend and ignores the noise. A wiggly curve with enough freedom can pass *exactly* through all ten points, scoring a perfect zero error on them, but between and beyond the points it swings wildly, because it has fitted the noise as if it were signal.

Try it in the demo above: as the degree goes up, training error only ever falls, while the error on fresh test points falls, bottoms out, and then rises again.

## Why it happens

A model overfits when it has more capacity than the data can constrain: too many parameters, too few examples, or training that runs too long. In the language of the [bias–variance tradeoff](entry:bias-variance-tradeoff), a very flexible model has low bias but high variance: retrain it on a slightly different sample and you get a very different fit.

## How to detect it

Never judge a model on the data it was trained on. Keep a separate **validation set** (or use [cross-validation](entry:cross-validation)), and watch the gap between training and validation performance. A widening gap is the signature of overfitting.

## How to prevent it

- **More data**, which constrains the model better than any trick.
- **Simpler models**, with fewer parameters or a lower degree.
- **[Regularization](entry:regularization)**, which penalises large weights so that only well-supported patterns survive.
- **Early stopping**, which halts training when validation error starts to rise.
- **[Dropout](entry:dropout)** and data augmentation for neural networks.

## A modern twist

Very large neural networks have far more parameters than training examples and can memorise random labels, yet they often generalise well. Researchers have observed **double descent**: as model size grows past the point where it can fit the training data exactly, test error can fall a second time. Why this happens is still an active research question.
