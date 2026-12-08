An AI winter is a period of years in which money, students and public enthusiasm drain away from artificial intelligence research, usually after promises have run well ahead of results. The word is a metaphor from the seasons: a boom, then a cold spell. Researchers began using it as a warning in the mid-1980s. It has since become a label for downturns placed in the mid-1970s and the late 1980s, though how deep they were is disputed.

## The usual story

The first winter is normally dated to the 1970s and traced to a handful of official reviews. In 1966 a US committee on automatic language processing (ALPAC) reported that machine translation of general scientific text was not yet useful and not in immediate prospect. Raw machine output was slower to read and less accurate than a human translation, and the government had spent roughly $20 million on the field over ten years. The committee did not call for an end to research. It recommended funding computational linguistics as a science, and practical aids for human translators. The task was [machine translation](entry:machine-translation).

In the UK, the Science Research Council asked the mathematician Sir James Lighthill to review the field. His report, published in 1973, split AI into three parts: automation for practical jobs, computer models of the nervous system, and a "bridge" between them, mainly robotics. He judged the bridge a disappointment and expected the field to fragment. In the US, the Mansfield Amendment of 1969 had already limited military support for basic research to work with a direct and apparent military use. A DARPA programme in speech understanding, which committed $3 million a year for five years from 1971, ended without its planned follow-on after disputes over whether it had met its goals.

## The second wave: expert systems

The second winter followed a commercial boom. An [expert system](entry:expert-system) stores a specialist's knowledge as if-then rules. One of the best known, XCON at Digital Equipment Corporation (DEC), configured VAX computer systems, and DEC claimed that it and a related system saved the company more than $40 million a year. Fear of Japan's Fifth Generation computer project helped to push money into the area, and new start-up companies appeared at what one participant recalled as about one a week. In 1983 DARPA announced its Strategic Computing programme, which committed $1 billion over a planned ten years.

At the 1984 conference of the American Association for Artificial Intelligence (AAAI), a panel called "The Dark Ages of AI" met in Austin, Texas. Drew McDermott warned that inflated expectations could end in disaster, and described a worst case that some were already calling "the AI Winter", by analogy with the debate about nuclear winter. The bubble burst in the late 1980s. Rule bases proved costly to maintain: by 1989 DEC had 59 technical staff looking after its own. Critics called such systems brittle, because a small change in the knowledge could make them obsolete. At the end of 1987 DARPA abandoned its autonomous land vehicle, one of Strategic Computing's three showcase applications.

```mermaid
timeline
    1966 : ALPAC report on machine translation
    1973 : Lighthill report in the UK
    1983 : DARPA announces Strategic Computing
    1984 : AAAI panel warns of an AI winter
    1987 : DARPA drops its autonomous land vehicle
```

## One reason programs stalled

Lighthill was inclined to single out the combinatorial explosion as the main cause of the field's disappointments. If a program must pick one of $b$ options at each of $d$ steps, there are $b^d$ sequences to consider. A method that handles ten steps may be hopeless at twenty, and faster hardware barely helps. A computer $S$ times faster can examine only $S$ times as many sequences, which adds about $\log_b S$ steps of depth. With ten options per step, a thousand-fold speed-up buys exactly three more steps. Lighthill argued that this kind of growth undermined programs that worked on small, tidy examples when they were pointed at realistic ones. It is a cousin of the [curse of dimensionality](entry:curse-of-dimensionality). The demo above lets you change both numbers.

## Were there really winters?

Historians now question the tidy picture. Thomas Haigh points out that the membership of ACM's special interest group on AI was 1,241 in 1973, about double its 1969 level, and about 3,500 by mid-1978. That does not look like a shrinking community, and he argues that a broad "first AI winter" of 1974 to 1980 is weakly supported. He reports that Lighthill was commissioned to justify cutting funding for Donald Michie's Edinburgh laboratory. Jon Agar reads the report as an expression of a general principle that good research stays close to practical problems, rather than as an attack on AI as such.

The late 1980s look different, but the money is not simple either. The National Research Council reports that US federal AI funding, not counting Strategic Computing, roughly tripled between 1984 and 1988. What collapsed was largely a commercial bubble in expert-system software, together with the applied funding behind Strategic Computing. Research did not stop. Work on [neural networks](entry:perceptron) continued under names such as machine learning and pattern recognition, and the "AI" label itself returned to favour only with [deep learning](entry:deep-learning).

Whether the present boom will end the same way is an open question. The causes in these cases were specific to their time: a funder's rules about military usefulness, and a bubble in one kind of software. They are warnings about hype, not a forecast.
