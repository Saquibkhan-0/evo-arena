/**
 * Evo Arena — Zero-Library Neuroevolution Engine
 * Default Topology: 9 -> 10 -> 6 -> 2 (180 trainable weights & biases)
 *   Layer 0->1: 9*10 + 10 = 100
 *   Layer 1->2: 10*6 + 6  = 66
 *   Layer 2->3: 6*2  + 2  = 14
 *   Total = 180 parameters
 */

class NeuralNetwork {
  constructor(layers = [9, 10, 6, 2], flatWeights = null) {
    this.layers = layers.slice();
    this.paramCount = NeuralNetwork.countParameters(this.layers);

    if (flatWeights && flatWeights.length === this.paramCount) {
      this.weights = Float32Array.from(flatWeights);
    } else {
      this.weights = new Float32Array(this.paramCount);
      this.randomize();
    }

    // Cached per-frame activations for the live glass-box visualizer
    this.lastActivations = this.layers.map((size) => new Array(size).fill(0));
  }

  static countParameters(layers) {
    let total = 0;
    for (let l = 0; l < layers.length - 1; l++) {
      total += layers[l] * layers[l + 1] + layers[l + 1];
    }
    return total;
  }

  randomize() {
    let offset = 0;
    for (let l = 0; l < this.layers.length - 1; l++) {
      const fanIn = this.layers[l];
      const fanOut = this.layers[l + 1];
      // Xavier-style scaling keeps initial tanh outputs responsive
      const scale = Math.sqrt(2 / (fanIn + fanOut));

      for (let j = 0; j < fanOut; j++) {
        for (let i = 0; i < fanIn; i++) {
          this.weights[offset++] = (Math.random() * 2 - 1) * scale * 1.4;
        }
        // Small random bias
        this.weights[offset++] = (Math.random() * 2 - 1) * 0.25;
      }
    }
  }

  forward(inputs) {
    let current = inputs.slice(0, this.layers[0]);
    this.lastActivations[0] = current.slice();

    let offset = 0;
    for (let l = 0; l < this.layers.length - 1; l++) {
      const inSize = this.layers[l];
      const outSize = this.layers[l + 1];
      const next = new Array(outSize);

      for (let j = 0; j < outSize; j++) {
        let sum = 0;
        for (let i = 0; i < inSize; i++) {
          sum += current[i] * this.weights[offset++];
        }
        sum += this.weights[offset++]; // neuron bias
        next[j] = Math.tanh(sum);
      }

      this.lastActivations[l + 1] = next;
      current = next;
    }

    return current; // [steering (-1..1), throttle/brake (-1..1)]
  }

  // Helper for ui.js to inspect exact edge weight between layer l (fromIdx) and l+1 (toIdx)
  getConnectionWeight(layerIdx, fromIdx, toIdx) {
    let offset = 0;
    for (let l = 0; l < layerIdx; l++) {
      offset += this.layers[l] * this.layers[l + 1] + this.layers[l + 1];
    }
    const stride = this.layers[layerIdx] + 1; // inputs + 1 bias per target neuron
    return this.weights[offset + toIdx * stride + fromIdx];
  }

  clone() {
    return new NeuralNetwork(this.layers, this.weights);
  }

  toJSON() {
    return {
      topology: this.layers.slice(),
      weights: Array.from(this.weights, (w) => Number(w.toFixed(5))),
    };
  }

  static fromJSON(data) {
    const layers = data.topology || [9, 10, 6, 2];
    return new NeuralNetwork(layers, data.weights);
  }
}

class GeneticAlgorithm {
  constructor(options = {}) {
    this.layers = options.layers || [9, 10, 6, 2];
    this.populationSize = options.populationSize || 70;
    this.eliteCount = options.eliteCount || 4;
    this.fineTuneClones = options.fineTuneClones || 6;
    this.tournamentSize = options.tournamentSize || 4;
    this.mutationRate = options.mutationRate ?? 0.10;
    this.mutationScale = options.mutationScale ?? 0.35;
  }

  createInitialPopulation() {
    const pop = [];
    for (let i = 0; i < this.populationSize; i++) {
      pop.push(new NeuralNetwork(this.layers));
    }
    return pop;
  }

  // Gaussian-like perturbation centered at 0
  static randomGaussian() {
    return (Math.random() + Math.random() + Math.random() - 1.5) * 1.15;
  }

  tournamentSelect(sortedCars) {
    let best = null;
    for (let i = 0; i < this.tournamentSize; i++) {
      const candidate = sortedCars[Math.floor(Math.random() * sortedCars.length)];
      if (!best || candidate.fitness > best.fitness) {
        best = candidate;
      }
    }
    return best.brain;
  }

  crossover(parentA, parentB) {
    const childWeights = new Float32Array(parentA.paramCount);
    for (let i = 0; i < parentA.paramCount; i++) {
      // Uniform crossover with occasional arithmetic blend
      const r = Math.random();
      if (r < 0.45) {
        childWeights[i] = parentA.weights[i];
      } else if (r < 0.90) {
        childWeights[i] = parentB.weights[i];
      } else {
        childWeights[i] = (parentA.weights[i] + parentB.weights[i]) * 0.5;
      }
    }
    return new NeuralNetwork(this.layers, childWeights);
  }

  mutate(brain, rate = this.mutationRate, scale = this.mutationScale) {
    for (let i = 0; i < brain.paramCount; i++) {
      if (Math.random() < rate) {
        brain.weights[i] += GeneticAlgorithm.randomGaussian() * scale;
        // Soft clamp to prevent exploding weights
        if (brain.weights[i] > 3.5) brain.weights[i] = 3.5;
        if (brain.weights[i] < -3.5) brain.weights[i] = -3.5;
      }
    }
    return brain;
  }

  evolve(cars) {
    const sorted = cars.slice().sort((a, b) => b.fitness - a.fitness);
    const bestCar = sorted[0];
    const avgFitness =
      sorted.reduce((acc, c) => acc + c.fitness, 0) / Math.max(1, sorted.length);

    const nextBrains = [];

    // 1. Elitism: preserve top 4 champions completely untouched
    for (let i = 0; i < Math.min(this.eliteCount, sorted.length); i++) {
      nextBrains.push(sorted[i].brain.clone());
    }

    // 2. Fine-tuning: clone #1 champion with subtle mutations to polish racing lines
    for (let i = 0; i < this.fineTuneClones && nextBrains.length < this.populationSize; i++) {
      const refined = bestCar.brain.clone();
      this.mutate(refined, Math.max(0.04, this.mutationRate * 0.55), this.mutationScale * 0.42);
      nextBrains.push(refined);
    }

    // 3. Crossover + Mutation for the remainder of the fleet
    while (nextBrains.length < this.populationSize) {
      const p1 = this.tournamentSelect(sorted);
      const p2 = this.tournamentSelect(sorted);
      const child = this.crossover(p1, p2);
      this.mutate(child, this.mutationRate, this.mutationScale);
      nextBrains.push(child);
    }

    return {
      nextBrains,
      bestFitness: bestCar.fitness,
      avgFitness,
      bestBrain: bestCar.brain.clone(),
      bestLaps: bestCar.laps,
    };
  }

  // Build a fleet seeded around a loaded JSON champion (for stage demos)
  seedFromChampion(championBrain) {
    const fleet = [];
    // 4 exact copies + rest lightly mutated variants so evolution can continue smoothly
    for (let i = 0; i < this.populationSize; i++) {
      const b = championBrain.clone();
      if (i >= this.eliteCount) {
        this.mutate(b, 0.08, 0.22);
      }
      fleet.push(b);
    }
    return fleet;
  }
}

window.NeuralNetwork = NeuralNetwork;
window.GeneticAlgorithm = GeneticAlgorithm;