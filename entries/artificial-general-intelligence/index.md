Most AI systems do one kind of job: a chess program plays chess, and an image classifier labels photographs. **Artificial general intelligence (AGI)** is the name for AI that is not confined in this way: a system able to handle a broad range of intellectual tasks, including unfamiliar ones. Beyond that loose description there is no agreed definition. People disagree about how broad, how skilled and how human-like such a system must be, and whether it has to act in the physical world. The word is at once a research goal, a target in the mission statements of AI companies, and a matter of dispute about whether it is well defined at all.

## Where the term comes from

The phrase appears in a 1997 paper on nanotechnology and international security by Mark Gubrud, who used "advanced artificial general intelligence" for AI systems that rival or surpass the human brain in complexity and speed (Gubrud, 1997). The researcher Ben Goertzel credits Shane Legg with coming up with the name when Goertzel was looking for a title for a book of essays that he and Cassio Pennachin were editing (Goertzel, blog post). Legg told a journalist in 2020 that "AGI" had "a ring to it as an acronym" (Heaven, 2020).

## Definitions in use

The definitions differ in what they measure.

| Source | What counts |
|---|---|
| Gubrud (1997) | AI systems rivalling or surpassing the brain in complexity and speed |
| OpenAI Charter | "highly autonomous systems that outperform humans at most economically valuable work" |
| Legg and Hutter (2007) | not AGI as such, but general intelligence: the ability to achieve goals in a wide range of environments |
| Morris et al. (2024) | generality (breadth) combined with performance (depth), in levels |
| Hendrycks et al. (2025) | the cognitive versatility and proficiency of a well-educated adult |

Morris and colleagues reviewed nine earlier approaches. They argue for defining AGI by what a system can do, not how it works. On that view a system need not be conscious, which is what Searle's "strong AI" (see the [Chinese room](entry:chinese-room)) would require, because there is no scientific consensus on how to test for consciousness. They also find the [Turing test](entry:turing-test) insufficient, since it often shows how easily people are fooled more than how intelligent a machine is. They credit the economic definition for being measurable, but say it misses abilities such as artistic creativity and emotional intelligence, and that it ties the definition to deployment, which they argue it should not. They treat physical ability as something that increases generality but is not a prerequisite.

## One formal attempt

Legg and Hutter (2007) turned expert definitions of intelligence into a number. Their measure, for an agent $\pi$ that acts in an environment and receives rewards, as in [reinforcement learning](entry:reinforcement-learning), is

$$\Upsilon(\pi) = \sum_{\mu \in E} 2^{-K(\mu)}\, V^{\pi}_{\mu}.$$

Here $E$ is the set of computable environments whose rewards, summed over all time, cannot exceed 1 (without that restriction a score could be infinite), $V^{\pi}_{\mu}$ is the expected total reward that agent $\pi$ earns in environment $\mu$, and $K(\mu)$ is the Kolmogorov complexity of $\mu$, roughly the length of the shortest program that describes it, measured relative to a chosen reference machine. The weight $2^{-K(\mu)}$ makes simple environments count more. The authors say $K$ cannot be computed exactly, only approximated.

A toy case shows how breadth and simplicity trade off. Take three environments with $K$ of 1, 2 and 3 bits, so the weights are $1/2$, $1/4$ and $1/8$. A specialist earns reward 1 in the simplest environment and 0 in the others, so $\Upsilon = 0.5$. A generalist earns 0.6 in all three, so $\Upsilon = 0.6 \times 0.875 = 0.525$. If the generalist earned only 0.5 everywhere, it would score 0.4375 and the specialist would win. The numbers are invented for illustration, not taken from the paper, and the real sum runs over infinitely many environments.

## Levels instead of a threshold

Morris and colleagues propose treating AGI as a ladder. Their general-purpose levels run from Emerging (equal to or somewhat better than an unskilled human) through Competent (at least the 50th percentile of skilled adults, across a wide range of non-physical tasks, including learning new skills), Expert (90th percentile) and Exceptional (99th) to Superhuman (outperforming all humans). They placed ChatGPT, Bard and Llama 2 at Emerging as of September 2023, and listed Competent as not yet achieved. Their stated aims include comparing models, assessing risk and tracking progress.

## Is it here yet?

Answers depend on the definition. Bubeck and colleagues (2023) argued that an early version of GPT-4 could reasonably be viewed as an early, still incomplete AGI system, and stressed its limitations. Hendrycks and colleagues (2025) scored systems on ten cognitive domains and reported 27 percent for GPT-4 and 57 percent for GPT-5, describing a "jagged" profile: strong on knowledge, with deficits such as long-term memory storage. Chollet (2019) objects that skill alone does not show intelligence, because prior knowledge and training data can inflate it. He proposes measuring how efficiently a system acquires new skills.

Researchers also disagree about the concept itself. In a 2020 article, Heaven quotes Legg describing AGI as a general-purpose "multi-tool", Joanna Bryson saying the word often stands for AI that has not been built yet, and Andrew Ng saying that progress in AI does not imply progress in AGI.

## Forecasts

A survey of 2,778 AI researchers, with a 15 percent response rate, asked when "high-level machine intelligence" would arrive: unaided machines doing every task better and more cheaply than human workers. The aggregate forecast was a 10 percent chance by 2027 and 50 percent by 2047, 13 years earlier than in the 2022 survey (Grace et al., 2024). A differently worded question, on automating all human occupations, gave a 50 percent date of 2116. The authors report that wording and framing changed the answers, so such dates are opinions that depend on the question, not measurements.

## Limits and misconceptions

AGI is not the same as consciousness, and it is not the same as superhuman performance: in the levels of Morris and colleagues, generality and performance are separate axes, so a general system can sit at any level from Emerging to Superhuman. No agreed test exists. Because forecasts and claims of progress depend on the definition, comparing them requires checking which one is meant. Debate about the risks of capable systems is covered in [AI alignment](entry:ai-alignment), and earlier periods when promises ran ahead of results in [AI winter](entry:ai-winter). Systems built on [large language models](entry:large-language-model) are the usual focus of current claims.
