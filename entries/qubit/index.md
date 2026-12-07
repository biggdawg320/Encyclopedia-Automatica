A classical bit is a switch: it is either 0 or 1. A **qubit** (quantum bit) is a quantum system with two distinguishable states, written `|0⟩` and `|1⟩`, that can also exist in a combination of both. Any two-level quantum system will do: the spin of an electron, the polarisation of a photon, two energy levels of a trapped ion, or the current in a tiny superconducting circuit.

The word was coined by Benjamin Schumacher, who used it in a 1995 paper on quantum information.

## Superposition

The general state of a qubit is

```
|ψ⟩ = α|0⟩ + β|1⟩
```

where `α` and `β` are complex numbers called **amplitudes**, with `|α|² + |β|² = 1`. This is a [superposition](entry:quantum-superposition): not "0 or 1, we just don't know which", but a genuinely different state that behaves differently from either. Amplitudes can be negative or complex, so they can cancel each other out, which is the same interference that produces the stripes in the [double-slit experiment](entry:double-slit-experiment).

## Measurement

Measuring a qubit in the standard basis always gives a plain 0 or 1: 0 with probability `|α|²`, 1 with probability `|β|²`. After the measurement, the qubit *is* in the state it reported, and the original amplitudes are gone. You can't read `α` and `β` out of a single qubit; you can only estimate them by preparing many identical copies and measuring each one.

## The Bloch sphere

Ignoring an overall phase that has no observable effect, every pure state of a single qubit corresponds to a point on the surface of a sphere, the **Bloch sphere**. `|0⟩` is the north pole, `|1⟩` the south pole, and equal superpositions sit on the equator, distinguished by their phase. Operations on one qubit (quantum gates) are rotations of this sphere.

## Entanglement

Two qubits have four basis states, `|00⟩`, `|01⟩`, `|10⟩` and `|11⟩`, and *n* qubits have 2ⁿ, each with its own amplitude. Some of these joint states can't be described as two separate qubits at all. In the state `(|00⟩ + |11⟩)/√2`, each qubit on its own gives a random result, yet the two results always match. This is [entanglement](entry:quantum-entanglement), and it is a resource that quantum algorithms and quantum cryptography depend on.

## Why qubits are hard to build

A qubit has to be isolated well enough that its environment doesn't learn its state (which causes [decoherence](entry:decoherence)), yet controllable enough to be operated on and measured. Real qubits lose their quantum state within microseconds to seconds, depending on the technology, and every operation adds a little error. Building a useful [quantum computer](entry:quantum-computer) means combining many imperfect physical qubits into fewer, much more reliable "logical" qubits through quantum error correction.
