Training a neural network means nudging millions of numbers, called parameters, so that the network's error goes down. Plain [gradient descent](entry:gradient-descent) uses one step size for all of them, which is awkward when some parameters need big moves and others need tiny ones. **Adam**, short for *adaptive moment estimation*, gives each parameter its own effective step size, adjusted as training goes on. It is one of the most widely used training methods in deep learning.

## How it works

Adam still moves each parameter downhill along its [gradient](entry:gradient-descent). The difference is that it keeps two running averages for every parameter, updated at each step $t$, where $g_t$ is the gradient at that step:

$$
m_t = \beta_1\, m_{t-1} + (1 - \beta_1)\, g_t
$$

$$
v_t = \beta_2\, v_{t-1} + (1 - \beta_2)\, g_t^2
$$

The first average, $m_t$, tracks the typical direction of the gradient, much like momentum. The second, $v_t$, tracks the typical size of the squared gradient. The decay rates $\beta_1$ and $\beta_2$ are numbers between 0 and 1 that set how much of the past each average remembers.

Both averages start at zero, so in the first steps they are pulled toward zero. Adam corrects for this by dividing each one by a factor that approaches 1 as training goes on:

$$
\hat m_t = \frac{m_t}{1 - \beta_1^{\,t}}, \qquad \hat v_t = \frac{v_t}{1 - \beta_2^{\,t}}
$$

Then each parameter $\theta$ is updated:

$$
\theta_t = \theta_{t-1} - \alpha\, \frac{\hat m_t}{\sqrt{\hat v_t} + \epsilon}
$$

Here $\alpha$ is the [learning rate](entry:learning-rate), and $\epsilon$ is a tiny number, usually about $10^{-8}$, that stops the division from dividing by zero. Each parameter gets its own division by $\sqrt{\hat v_t}$, which is what makes the step size adaptive.

## A worked example

Take one parameter and use the defaults: $\alpha = 0.001$, $\beta_1 = 0.9$, $\beta_2 = 0.999$. Suppose its first gradient is $g_1 = 2$.

- $m_1 = 0.1 \times 2 = 0.2$ and $v_1 = 0.001 \times 2^2 = 0.004$.
- After correction, $\hat m_1 = 0.2 / 0.1 = 2$ and $\hat v_1 = 0.004 / 0.001 = 4$.
- The step is $0.001 \times 2 / \sqrt{4} = 0.001$.

Now suppose the first gradient is $200$ instead of $2$. The corrected averages become $\hat m_1 = 200$ and $\hat v_1 = 40\,000$, and the step is $0.001 \times 200 / \sqrt{40\,000} = 0.001$ again. On the first step, the size of the gradient cancels out and the parameter moves by about the learning rate. Later steps depend on the history of the gradients, but the same normalising idea holds.

## Choosing its parameters

The original paper and common implementations use $\alpha = 0.001$, $\beta_1 = 0.9$, $\beta_2 = 0.999$ and $\epsilon = 10^{-8}$ as defaults. The learning rate is still the setting that matters most. A large one can make training diverge, and a small one makes it crawl. The decay rates matter less in practice. A smaller $\beta_2$ lets $v_t$ react faster to changes in gradient size, at the cost of noisier step sizes.

## Limits and variants

**Convergence.** The original paper gave an argument for convergence on convex problems, which are the simple, bowl-shaped problems where gradient methods are well understood. In 2018, Reddi, Kale and Kumar showed that this argument had a flaw and gave a simple convex example on which Adam fails to converge. The problem is that $v_t$ can shrink after a few large gradients, which lets the step size suddenly grow. Their fix, **AMSGrad**, keeps the largest value $v_t$ has reached so far, so the step size cannot grow that way. PyTorch's Adam offers AMSGrad as an option. In practice, Adam works well on many non-convex problems, such as training deep networks, but there is no general guarantee of convergence there.

**Weight decay.** A common way to keep parameters small is to add a penalty on their size, called weight decay. In Adam, the penalty is scaled by the same per-parameter division as the gradient, so it no longer acts as a plain pull toward zero. **AdamW** applies the decay separately from the adaptive update. PyTorch's Adam has a `decoupled_weight_decay` option that makes it equivalent to AdamW.

**Memory.** Adam stores two extra numbers for every parameter, so it needs more memory than plain gradient descent.

## Why it matters

Diederik Kingma and Jimmy Ba introduced Adam in a 2014 preprint, and it was published at the ICLR 2015 conference. Its adaptive steps came from earlier methods such as AdaGrad and RMSProp, which also gave each parameter its own step size. Adam combined that idea with momentum, and it added bias correction so that the averages are accurate from the first step.

Adam is popular because it usually trains well with little tuning. It works across many architectures, and its default settings often give a reasonable starting point. Adam, or a variant of it, is a standard choice for training large [transformer](entry:transformer) models.
