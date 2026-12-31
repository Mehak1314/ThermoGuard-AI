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
| **Best Model** | Random Forest · **R²=0.9710 · RMSE=2.97°C · MAE=1.95°C · MAPE=2.75%** |
| **Frontend** | React 18 + Vite + Tailwind CSS + Recharts |
| **Backend** | FastAPI + Uvicorn + Pydantic |
| **ML Stack** | Scikit-learn + Pandas + NumPy + Joblib |

---

## 📊 Model Performance (Stratified 70/30 Split across Cases 1–8)

| Model | Test R² | RMSE (°C) | MAE (°C) | MAPE | 5-Fold CV R² | Air RMSE | Hybrid RMSE |
|---|---:|---:|---:|---:|---:|---:|---:|
| Linear Regression | 0.8781 | 6.08 | 4.85 | 7.73% | 0.8792 ± 0.0023 | 6.36°C | 5.55°C |
| Decision Tree (Shallow) | 0.9468 | 4.02 | 2.82 | 3.87% | 0.9453 ± 0.0012 | 4.93°C | 1.22°C |
| **Random Forest** | **0.9710** | **2.97** | **1.95** | **2.75%** | **0.9715 ± 0.0003** | **3.63°C** | **0.98°C** |

---

## 📁 Project Structure

```text
server-cpu-prediction/
├── backend/
│   ├── main.py              # FastAPI application (analytics, filtering, prediction)
│   ├── prepare_dataset.py   # Transforms raw HEATWISE OCP CSVs into unified ML dataset
│   ├── train.py             # Reproducible training & evaluation script
│   ├── model_loader.py      # Model/scaler loading singleton
│   ├── schemas.py           # Pydantic request/response schemas
│   ├── requirements.txt     # Python dependencies
│   └── models/              # Saved artifacts (rf_model.pkl, dt_model.pkl, lr_model.pkl, scaler.pkl, metadata.json)
│
├── data/
│   ├── server_cpu_ocp_heatwise.csv  # Unified ML-ready per-CPU telemetry (36,618 rows × 24 cols)
│   └── heatwise_ocp/                # Original Zenodo package CSVs & documentation
│
├── frontend/
│   ├── src/pages/
│   │   ├── Overview.jsx              # Air vs Hybrid KPIs, load-step curves, Cases 1–8, SRV1–SRV9 spread
│   │   ├── DatasetExplorer.jsx       # Cooling/Case/Server filters, dynamic histograms, correlations
│   │   ├── ModelPerformance.jsx      # Per-mode & per-case RMSE, Actual vs Predicted, residuals
│   │   ├── TemperaturePrediction.jsx # Case 1–8 presets, cooling toggle, counterfactual comparison
│   │   └── AboutProject.jsx          # HEATWISE OCP provenance, citation, preprocessing, test cases
│   └── src/components/               # Sidebar, Topbar
```

---

## ⚙️ ML Pipeline

1. **Unpivot & Merge (`backend/prepare_dataset.py`)**
   - Unpivots 9 servers × 2 CPU sockets from `ocp_air_cooling_5min.csv` and `ocp_hybrid_cooling_5min.csv`
   - Recovers missing hybrid `srv1` CPU utilization from `ocp_hybrid_cpu_core_frequency_5min.csv`
   - Scales per-server utilization `×2` to align with `cpu_utilisation_pct__mean` (physical-core `stress-ng` load steps: Idle / 25% / 50% / 75% / 100%)
   - Keeps steady-state labeled **Cases 1–8** and removes 15 timestamps with offline server sensors → **36,618 rows**
   - Imputes hybrid `srv1` clock speed from matching `(Case_ID, load bucket)` mean
2. **Feature Engineering (8 raw + 2 engineered = 10 leak-free features)**
   - Raw: `Cooling_Mode`, `CPU_Utilization`, `CPU_Power_W`, `Clock_Speed_GHz`, `Ambient_Temperature_C`, `Diff_Pressure_Pa`, `Airflow_m3_h`, `Relative_Humidity_pct`
   - Engineered: `Power_Airflow_Ratio = (CPU_Power_W / Airflow_m3_h) × 100`, `Workload_Power = CPU_Utilization × CPU_Power_W`
3. **Training & Evaluation (`backend/train.py`)**
   - Stratified 70/30 split by `Case_ID` (`25,632` train / `10,986` test)
   - `StandardScaler` fit on training split only
   - 5-fold cross-validation plus per-mode (Air/Hybrid) and per-case (C1–C8) RMSE breakdown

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
| `GET` | `/api/metrics` | Dataset stats, model metrics, per-mode/per-case errors, feature importance |
| `GET` | `/api/models` | Available trained models with Air/Hybrid RMSE |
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
    "clock_speed_ghz": 2.05,
    "ambient_temperature_c": 35.0,
    "diff_pressure_pa": 4.0,
    "airflow_m3_h": 235.0,
    "relative_humidity_pct": 15.0,
    "model_name": "Random Forest"
  }'
```
