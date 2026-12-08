AlexNet is an image-recognition neural network built at the University of Toronto by Alex Krizhevsky, Ilya Sutskever and Geoffrey Hinton. In the 2012 ImageNet contest it named the objects in photographs, choosing among 1000 categories, with a top-5 error of 15.3% against 26.2% for the runner-up. (An answer is "top-5 correct" if the true category is among a system's five best guesses.) The margin, and the fact that the winner was a deep [convolutional neural network](entry:convolutional-neural-network) trained on graphics cards, are why the result is often dated as the start of the modern [deep learning](entry:deep-learning) boom. The paper never used the name: the contest report lists the team as SuperVision, and "AlexNet", after the first author, came into use afterwards.

## The task

ImageNet holds over 15 million labelled photographs in about 22,000 categories. The contest, the ImageNet Large Scale Visual Recognition Challenge, ran yearly from 2010 on a subset: 1000 categories, about 1.28 million training photos, 50,000 for validation and 100,000 for testing. Labels came from crowd workers on Amazon Mechanical Turk. The winning top-5 error was 28.2% in 2010 and 25.8% in 2011. The organisers' report calls the 2012 contest "a turning point for large-scale object recognition".

## The architecture

The network has eight layers that hold weights. Five are convolutional: each slides a set of small filters over the picture, so one pattern detector is reused at every position. Three are fully connected: each unit looks at every output of the layer before. A [softmax](entry:softmax) over the last 1000 units gives probabilities. The paper reports 60 million parameters and 650,000 neurons.

- **Input:** a 224 × 224 colour crop of a photograph (150,528 numbers).
- **Layer 1:** 96 filters of 11 × 11 pixels, moved four pixels at a time.
- **Layers 2 to 5:** 256 filters of 5 × 5, then 384, 384 and 256 filters of 3 × 3.
- **Max-pooling,** which keeps the largest value in each 3 × 3 patch, follows layers 1, 2 and 5.
- **Layers 6 and 7:** 4096 units each. **Layer 8:** 1000 units.

The demo above counts what each layer holds from these sizes. An 11 × 11 filter moved four pixels at a time fits evenly on 227 pixels, not the paper's 224, so the count assumes 227, and it assumes padding the paper does not state. It finds about 61 million weights, close to the paper's figure. Most of them, 96%, sit in the three fully connected layers, while 92% of the multiply-adds for one image happen in the five convolutional layers. A 2014 paper by Krizhevsky on a one-tower variant reports similar proportions: about 90–95% of the computation and about 5% of the parameters in the convolutional layers.

## What made it trainable

Four ingredients, all described in the paper, made so large a network trainable.

- **ReLU units.** Each neuron outputs the larger of zero and its input, the [rectified linear unit](entry:relu), instead of a saturating curve such as tanh. On a four-layer test network this reached 25% training error about six times faster than tanh, though the paper notes the gain depends on the architecture.
- **Two graphics cards.** A single 3 GB card limited the network's size, so the filters were split over two cards that exchanged data only at certain layers. Training took five to six days on two GTX 580 cards. The split also lowered top-1 and top-5 error by 1.7% and 1.2% against a one-card network with half as many filters per layer.
- **Fighting [overfitting](entry:overfitting).** With 60 million parameters and 1.2 million photos, memorising is easy. The authors cut random 224 × 224 crops from 256 × 256 photos and mirrored them, enlarging the training set by a factor of 2048. They also used [dropout](entry:dropout): each unit in the first two fully connected layers was silenced with probability 0.5 during training. Hinton and colleagues, including Krizhevsky and Sutskever, had described dropout in a July 2012 preprint.
- **Plain training.** [Stochastic gradient descent](entry:stochastic-gradient-descent), with gradients from [backpropagation](entry:backpropagation), ran for about 90 passes over the training set in batches of 128 photos.

## The result

On the 2012 data the paper reports a top-5 error of 18.2% for one network (on the validation set), 16.4% for the average of five, and 15.3% when two more networks, first trained on the larger 15-million-photo ImageNet release of 2011, were added. The organisers' report gives the winning entry 16.4%. Removing any one middle convolutional layer cost about 2% in top-1 accuracy, which the authors took to mean that depth matters. The first-layer filters included ones tuned to orientation and spatial frequency, and coloured blobs. Those on one card were mostly colour-agnostic and those on the other mostly colour-specific, in every run.

## Not the first, and not the end

AlexNet did not invent convolutional networks or GPU training. LeCun and colleagues described a commercially deployed system, built on convolutional character recognisers, that read several million bank cheques per day, in a paper of 1998. In 2011 Ciresan and colleagues reported GPU-trained convolutional networks with the best published results on three image benchmarks: MNIST, CIFAR-10 and NORB. What was new in 2012 was the combination, at the scale of ImageNet. The Computer History Museum, which published the original source code in 2025 in partnership with Google, describes it as the moment deep networks, large datasets and GPU computing first came together. It also warns that many "AlexNet" repositories on GitHub are recreations.

Progress was quick. The winning top-5 error fell from 16.4% to 6.7% in three years, with GoogLeNet in 2014, and one trained human annotator reached 5.1% on a sample of 1500 images. Such networks remain fragile: tiny, aimed changes to a photo can flip their answer (see [adversarial example](entry:adversarial-example)).
