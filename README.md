# Evo Arena

**Browser-Native 3D Autonomous Racing & Neuroevolution Simulator**  
*Built by Team Tech Titans*

Evo Arena is an offline-capable autonomous driving testbed where a fleet of 70 AI cars teaches itself to drive from scratch in real time—built without external machine learning frameworks or third-party physics engines.

---

## Key Features

* **Glass-Box Neural Network (`9–10–6–2` • 180 Parameters):** Custom feed-forward neural network (`Float32Array` + `Math.tanh`) with a live HUD displaying every neuron activation and connection weight as 7 raycast sensors, speed (`SPD`), and surface grip (`GRP`) map to continuous steering (`STR`) and throttle/brake (`THR`).
* **Real-Time Neuroevolution & 20× Turbo Mode:** Decoupled 2D physics execute up to 20 simulation ticks per rendered frame. Generations evolve via elitism (top 4 preserved), leader fine-tuning, tournament selection, crossover, and adjustable mutation.
* **Multi-Track & Endless Procedural Highway:** Switch tracks on the fly without wiping evolved brains across **GP Circuit**, **Tech Chicane**, **Drift Ring**, and **Endless ∞** (an infinite procedurally generated highway that streams ahead in real time).
* **Custom 2D Drift Physics & Dynamic Rain:** Separates forward momentum from lateral slide. Toggling **Rain / Ice** cuts surface grip from `1.0` to `0.5`, loosens sideways friction, renders 3D rain particles and wet asphalt reflections, and feeds live traction into the AI's 9th input neuron.
* **Dual Viewports & 3D Camera Rigs:** Toggle between **3D Stadium** (**God View**, **Chase Cam**, **Driver POV**) and **2D Telemetry** (predicted trajectory ribbon, tire skid marks, and crash heatmap).
* **Interactive Stress-Testing:** Click and drag glowing 3D barriers directly onto any road to test obstacle avoidance, or enable **Human vs. AI** (`WASD` / Arrow keys) to race head-to-head against the evolved leader.
* **Champion Persistence:** Save and reload trained 180-parameter AI brains as portable JSON snapshots via FastAPI.

---

## Architecture & Tech Stack

Evo Arena uses a **95% client-side / 5% server-side** split so physics and neural inference run with zero network latency:

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Backend & Persistence** | Python 3, FastAPI, Uvicorn | Serves static assets and `/champions`, `/save-champion`, and `/load-champion` JSON endpoints |
| **AI & Neuroevolution** | Vanilla JavaScript (`Float32Array`) | Custom `9–10–6–2` neural network and Genetic Algorithm (`static/brain.js`) |
| **Physics & Sensors** | Custom 2D Vector & Segment Math | 7-ray wall intersections, bicycle drift model, and sequential checkpoint gates (`static/sim.js`) |
| **3D Stadium Renderer** | Three.js (WebGL `r128`) | Extruded circuit walls, 3D cars, laser beams, rain particles, and camera rigs (`static/ui.js`) |
| **2D HUD & Telemetry** | HTML5 Canvas 2D & CSS3 | Live 180-parameter brain X-ray, Best vs. Average fitness chart, and control deck (`static/index.html`) |

---

## Project Structure

```text
evo-arena/
├── server.py              # FastAPI server & JSON champion persistence API
├── requirements.txt       # Python dependencies (fastapi, uvicorn)
├── champions/             # Saved neural network weight snapshots (.json)
└── static/
    ├── index.html         # Split-viewport UI & telemetry sidebar
    ├── styles.css         # Dark-mode motorsport HUD styling
    ├── brain.js           # 9-10-6-2 NeuralNetwork & GeneticAlgorithm
    ├── sim.js             # Track generator, raycaster, drift physics & simulation loop
    ├── ui.js              # Three.js 3D renderer, 2D canvas & live HUD charts
    └── three.min.js       # Bundled Three.js library for offline execution
```

---

## Quickstart

1. **Clone the repository:**
   ```bash
   git clone [https://github.com/Saquibkhan-0/evo-arena.git](https://github.com/Saquibkhan-0/evo-arena.git)
   cd evo-arena
   ```

2. **Create a virtual environment and install dependencies:**
   ```bash
   python3 -m venv .venv
   source .venv/bin/activate   # On Windows: .venv\Scripts\activate
   pip install -r requirements.txt
   ```

3. **Launch the simulator:**
   ```bash
   uvicorn server:app --reload
   ```
   Open **`http://127.0.0.1:8000`** in your browser.

---

## Controls & Demo Tips

* **Fast Training:** Click **20×** in *Simulation Speed* for ~15–20 seconds until the fleet consistently clears laps, then drop back to **1×** and switch to **Chase Cam** or **Driver POV**.
* **Draw Custom Barriers:** Click and drag anywhere across the track in 2D or 3D view to place orange obstacles.
* **Human vs. AI:** Toggle **Human vs AI** and drive the green car using `W A S D` or the **Arrow keys**.
