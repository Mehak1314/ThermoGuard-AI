# ThermoGuard AI — HEATWISE OCP Server CPU Temperature Prediction

A full-stack machine learning application trained on **real experimental data** from nine Open Compute Project (OCP) Winterfell servers (2 × Intel Xeon E5-2678 v3 each) tested in the RISE ICE datacenter wind tunnel (Luleå, Sweden), comparing **air cooling (Cases 1–5)** against **hybrid two-phase direct-to-chip liquid cooling (Cases 6–8)**.

> **Research Citation:** V.E. Ahmadi, H.A. Barestrand, J. Summers, C. Yilmaz, *Case Studies in Thermal Engineering* 78 (2026) 107650, DOI `10.1016/j.csite.2026.107650`.  
> **Funding:** HEATWISE project, EU Horizon Europe grant `101138491`; Swiss SERI contract `23.00606`.

---

## 📋 Project Overview

| Item | Detail |
|---|---|
| **Task** | Regression — Predict per-CPU Temperature (°C) |
| **Unified Dataset** | `server_cpu_ocp_heatwise.csv` · **36,618 records** (23,514 Air · 13,104 Hybrid) |
| **Raw Source Package** | `data/heatwise_ocp/` (air, hybrid, per-core frequency CSVs, `CASES.csv`, `DATA_DICTIONARY.csv`) |
| **Features** | **8 strict causal prediction-time features** (6 raw + 2 engineered) |
| **Best Model** | `ModeAwareRandomForest` (separate Air & Hybrid sub-ensembles, `2.76 MB`) |
| **Frontend** | React 18 + Vite + Tailwind CSS + Recharts |
| **Backend** | FastAPI + Uvicorn + Pydantic |
| **ML Stack** | Scikit-learn + Pandas + NumPy + Joblib |

---

## 📊 Rigorous Three-Protocol Model Performance

Every model is evaluated across three progressively stricter validation schemes:

| Model | Stratified 70/30 R² *(seen cases)* | Stratified RMSE | Leave-One-Server-Out R² *(unseen server)* | LOSO RMSE | **Leave-One-Case-Out R² *(unseen experiment)*** | **LOCO RMSE** | LOCO MAPE |
|---|---:|---:|---:|---:|---:|---:|---:|
| Linear Regression | 0.8709 | 6.26°C | 0.8695 | 6.31°C | 0.5844 | 11.25°C | 14.50% |
| Decision Tree (Shallow) | 0.9468 | 4.02°C | 0.9434 | 4.15°C | 0.7545 | 8.65°C | 7.49% |
| **`ModeAwareRandomForest`** | **0.9644** | **3.29°C** | **0.9555** | **3.68°C** | **0.9246** | **4.79°C** | **5.18%** |

### Why This Matters (Leakage & Extrapolation Hardening)

An initial 10-feature single Random Forest achieved `0.9710 R²` on a stratified 70/30 split, but dropped to **`0.8258 R² (RMSE 7.28°C)`** under Leave-One-Case-Out (`GroupKFold` by `Case_ID`):
1. **`Relative_Humidity_pct` acted as a spurious date/`Case_ID` proxy** (e.g., Case 6 ≈ 29.5%, Cases 3–5 ≈ 10.5–11.2%). Dropping it lifted LOCO R² from `0.8258 → 0.9025`.
2. **`Clock_Speed_GHz` is downstream of thermal throttling** (~93°C in air cooling). Dropping it further improved LOCO R² (`0.8258 → 0.8422`).
3. **Cross-mode tree bleeding** at shared `45°C` inlet temp hurt Hybrid Case 8 (`R² = -69.53, RMSE = 13.57°C`). Switching to **`ModeAwareRandomForest`** (separate Air and Hybrid sub-ensembles) fixed **every held-out case** to positive R² — Case 8 improved to **`R² = +0.4226, RMSE = 1.23°C (MAE 0.94°C)`**, lifting overall LOCO to **`R² = 0.9246, RMSE = 4.79°C`** while shrinking `rf_model.pkl` from **52.59 MB → 2.76 MB**.

---

## 📁 Project Structure

```text
server-cpu-prediction/
├── backend/
│   ├── main.py              # FastAPI application (analytics, filtering, prediction)
│   ├── prepare_dataset.py   # Transforms raw HEATWISE OCP CSVs into unified ML dataset
│   ├── models_def.py        # Shared ModeAwareRandomForest estimator
│   ├── train.py             # Training + Stratified, LOSO & LOCO group validation
│   ├── model_loader.py      # Model/scaler loading singleton
│   ├── schemas.py           # Pydantic request/response schemas
│   ├── requirements.txt     # Python dependencies
│   └── models/              # Compressed artifacts (rf_model.pkl 2.76 MB, dt, lr, scaler, metadata.json)
│
├── data/
│   ├── server_cpu_ocp_heatwise.csv  # Unified ML-ready per-CPU telemetry (36,618 rows × 24 cols)
│   └── heatwise_ocp/                # Original Zenodo package CSVs & documentation
│
└── frontend/
    ├── src/pages/
    │   ├── Overview.jsx              # Air vs Hybrid KPIs, load-step curves, Cases 1–8, SRV1–SRV9 spread
    │   ├── DatasetExplorer.jsx       # Cooling/Case/Server filters, dynamic histograms, correlations
    │   ├── ModelPerformance.jsx      # Stratified/LOSO/LOCO comparison, toggleable scatter, feature audit
    │   ├── TemperaturePrediction.jsx # Case 1–8 presets, cooling toggle, counterfactual comparison
    │   └── AboutProject.jsx          # HEATWISE OCP provenance, citation, preprocessing, test cases
    └── src/components/               # Sidebar, Topbar
```

---

## ⚙️ Prediction-Time Feature Audit

| Feature | Category | Notes |
|---|---|---|
| `Cooling_Mode` | Config | Known hardware architecture (`0` = Air, `1` = Hybrid Liquid). |
| `Ambient_Temperature_C` | Setpoint | Tunnel inlet air temperature before servers. |
| `Diff_Pressure_Pa` | Setpoint | Wind-tunnel differential pressure (`WT3_SA3`). |
| `Airflow_m3_h` | Setpoint | Volumetric airflow determined by DP & fan curve. |
| `CPU_Utilization` | Live Telemetry | OS / `stress-ng` load (estimate from plan for ahead-of-time runs). |
| `CPU_Power_W` | Live Telemetry | Per-socket RAPL / energy meter draw. |
| `Power_Airflow_Ratio` | Engineered | `(CPU_Power_W / Airflow_m3_h) × 100` — zero target leakage. |
| `Workload_Power` | Engineered | `CPU_Utilization × CPU_Power_W` — zero target leakage. |

**Excluded:** `Relative_Humidity_pct` (date/case proxy), `Clock_Speed_GHz` (throttling-downstream), `DIMM_Temp_C` / `PCH_Temp_C` / `Server_Outlet_Temp_C` (downstream thermal sensors), and `Fan_Speed_rpm` (fixed ~900 rpm).

---

## 🚀 Quick Start

```bash
# 1. Install backend deps
cd server-cpu-prediction/backend
pip install -r requirements.txt

# 2. (Optional) Rebuild unified dataset & retrain models
python prepare_dataset.py
python train.py

# 3. Run FastAPI backend
uvicorn main:app --reload --port 8000

# 4. Install frontend deps & start Vite dev server (in a new terminal)
cd server-cpu-prediction/frontend
npm install
npm run dev
```

API docs: `http://localhost:8000/docs` · Frontend: `http://localhost:5173`

---

## 🔌 API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Backend, dataset, and model status |
| `GET` | `/api/metrics` | Stratified, LOSO & LOCO metrics, per-case errors, feature audit, importance |
| `GET` | `/api/models` | Available trained models with LOSO, LOCO, and Air/Hybrid RMSE |
| `GET` | `/api/cases` | Experimental Case 1–8 presets (75% load medians) |
| `POST` | `/api/predict` | Predict CPU temperature + counterfactual alternate cooling mode prediction |
| `GET` | `/api/dataset` | Paginated telemetry with `cooling_mode`, `case_id`, `server_id`, and `search` filters |
| `GET` | `/api/dataset/stats` | Air vs Hybrid histograms, dynamic feature distributions, load-step & server stats |

### Example Prediction Request

```bash
curl -X POST http://localhost:8000/api/predict \
  -H "Content-Type: application/json" \
  -d '{
    "cooling_mode": 0,
    "cpu_utilization": 76.5,
    "cpu_power_w": 95.0,
    "ambient_temperature_c": 35.0,
    "diff_pressure_pa": 4.0,
    "airflow_m3_h": 235.0,
    "model_name": "Random Forest"
  }'
```
