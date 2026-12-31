"""
main.py — FastAPI backend for HEATWISE OCP Server CPU Temperature Prediction
"""

import pathlib
import numpy as np
import pandas as pd
from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from typing import Optional

from schemas import PredictionRequest, PredictionResponse
from model_loader import loader

DATA_PATH = pathlib.Path(__file__).parent.parent / "data" / "server_cpu_ocp_heatwise.csv"

# Columns exposed for distribution charts and exploration
EXPLORABLE_NUMERIC_COLS = [
    "Temperature",
    "CPU_Utilization",
    "CPU_Power_W",
    "Clock_Speed_GHz",
    "Ambient_Temperature_C",
    "Diff_Pressure_Pa",
    "Airflow_m3_h",
    "Relative_Humidity_pct",
    "Server_Inlet_Temp_C",
    "Server_Outlet_Temp_C",
    "DIMM_Temp_C",
    "PCH_Temp_C",
    "Fan_Speed_rpm",
    "HRU_Cooling_Power_W",
]

# Cache dataframe in memory after first load for fast API responses
_cached_df: Optional[pd.DataFrame] = None


def _get_df() -> pd.DataFrame:
    global _cached_df
    if _cached_df is None:
        if not DATA_PATH.exists():
            raise HTTPException(status_code=404, detail="HEATWISE OCP dataset file not found. Run prepare_dataset.py.")
        _cached_df = pd.read_csv(DATA_PATH)
    return _cached_df


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        loader.load()
        print("Models loaded successfully.")
    except FileNotFoundError as e:
        print(f"WARNING: {e}")
        print("    Run: cd backend && python train.py")
    if DATA_PATH.exists():
        _get_df()
        print(f"Dataset cached: {DATA_PATH.name}")
    yield


app = FastAPI(
    title="HEATWISE OCP Server CPU Temperature Prediction API",
    description=(
        "ML-powered API trained on real experimental OCP Winterfell server data "
        "(Air vs Hybrid Two-Phase Direct-to-Chip Liquid Cooling, RISE ICE Datacenter)."
    ),
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Health ─────────────────────────────────────────────────────────────────────
@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "models_loaded": loader.loaded,
        "available_models": loader.available_models if loader.loaded else [],
        "dataset": DATA_PATH.name,
        "dataset_ready": DATA_PATH.exists(),
    }


# ── Metrics ────────────────────────────────────────────────────────────────────
@app.get("/api/metrics")
def get_metrics():
    if not loader.loaded:
        raise HTTPException(status_code=503, detail="Models not loaded. Run train.py first.")
    return {
        "dataset_stats": loader.metadata["dataset_stats"],
        "model_metrics": loader.metadata["metrics"],
        "mode_metrics": loader.metadata.get("mode_metrics", {}),
        "case_metrics": loader.metadata.get("case_metrics", {}),
        "feature_importance": loader.metadata["feature_importance"],
        "actual_vs_predicted": loader.metadata["actual_vs_predicted"],
        "case_presets": loader.metadata.get("case_presets", []),
        "thresholds": loader.metadata["thresholds"],
        "features": loader.metadata.get("features", []),
    }


# ── Models list ────────────────────────────────────────────────────────────────
@app.get("/api/models")
def get_models():
    if not loader.loaded:
        raise HTTPException(status_code=503, detail="Models not loaded.")
    models_info = []
    for name in loader.available_models:
        m = loader.metadata["metrics"].get(name, {})
        models_info.append({
            "name": name,
            "r2": m.get("r2", 0),
            "rmse": m.get("rmse", 0),
            "mse": m.get("mse", 0),
            "mae": m.get("mae", 0),
            "mape": m.get("mape", 0),
            "cv_r2_mean": m.get("cv_r2_mean", 0),
            "cv_r2_std": m.get("cv_r2_std", 0),
            "train_r2": m.get("train_r2", 0),
            "test_r2": m.get("test_r2", 0),
            "mode_metrics": loader.metadata.get("mode_metrics", {}).get(name, {}),
        })
    return {"models": models_info}


# ── Case Presets ───────────────────────────────────────────────────────────────
@app.get("/api/cases")
def get_cases():
    if not loader.loaded:
        raise HTTPException(status_code=503, detail="Models not loaded.")
    return {"cases": loader.metadata.get("case_presets", [])}


# ── Predict ────────────────────────────────────────────────────────────────────
@app.post("/api/predict", response_model=PredictionResponse)
def predict(request: PredictionRequest):
    if not loader.loaded:
        raise HTTPException(status_code=503, detail="Models not loaded. Run train.py first.")

    model_name = request.model_name or "Random Forest"
    if model_name not in loader.available_models:
        raise HTTPException(
            status_code=400,
            detail=f"Model '{model_name}' not found. Available: {loader.available_models}",
        )

    try:
        pred_temp, power_airflow_ratio, workload_power = loader.predict(
            cooling_mode=request.cooling_mode,
            cpu_utilization=request.cpu_utilization,
            cpu_power_w=request.cpu_power_w,
            clock_speed_ghz=request.clock_speed_ghz,
            ambient_temperature_c=request.ambient_temperature_c,
            diff_pressure_pa=request.diff_pressure_pa,
            airflow_m3_h=request.airflow_m3_h,
            relative_humidity_pct=request.relative_humidity_pct,
            model_name=model_name,
        )

        # What-if counterfactual: predict the exact same workload under the alternate cooling mode
        alt_mode = 1 - request.cooling_mode
        alt_temp, _, _ = loader.predict(
            cooling_mode=alt_mode,
            cpu_utilization=request.cpu_utilization,
            cpu_power_w=request.cpu_power_w,
            clock_speed_ghz=request.clock_speed_ghz,
            ambient_temperature_c=request.ambient_temperature_c,
            diff_pressure_pa=request.diff_pressure_pa,
            airflow_m3_h=request.airflow_m3_h,
            relative_humidity_pct=request.relative_humidity_pct,
            model_name=model_name,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

    status_msg, status_level = loader.get_thermal_status(pred_temp)

    mode_label = "Hybrid Liquid Cooling" if request.cooling_mode == 1 else "Air Cooling"
    alt_label = "Air Cooling" if request.cooling_mode == 1 else "Hybrid Liquid Cooling"

    return PredictionResponse(
        predicted_temperature=round(pred_temp, 2),
        alternate_cooling_temperature=round(alt_temp, 2),
        cooling_mode_used=mode_label,
        alternate_cooling_mode=alt_label,
        temperature_delta_vs_alternate=round(pred_temp - alt_temp, 2),
        model_used=model_name,
        thermal_status=status_msg,
        thermal_level=status_level,
        power_airflow_ratio=round(power_airflow_ratio, 3),
        workload_power=round(workload_power, 1),
        disclaimer=(
            "This estimate is generated by ML models trained on experimental HEATWISE OCP Winterfell "
            "wind-tunnel data (Intel Xeon E5-2678 v3). It does not replace IPMI/BMC hardware safety "
            "monitoring, BIOS thermal protection, or physical facility diagnostics."
        ),
    )


# ── Dataset ────────────────────────────────────────────────────────────────────
@app.get("/api/dataset")
def get_dataset(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    search: Optional[str] = None,
    cooling_mode: Optional[str] = Query(default=None, description="Filter by 'air' or 'hybrid'"),
    case_id: Optional[int] = Query(default=None, ge=1, le=8),
    server_id: Optional[str] = Query(default=None),
):
    df = _get_df()
    total_records = len(df)
    filtered = df

    if cooling_mode and cooling_mode.lower() in ("air", "hybrid"):
        filtered = filtered[filtered["Cooling_Mode_Label"] == cooling_mode.lower()]

    if case_id is not None:
        filtered = filtered[filtered["Case_ID"] == case_id]

    if server_id and server_id.lower() != "all":
        filtered = filtered[filtered["Server_ID"] == server_id.lower()]

    if search and search.strip():
        q = search.strip()
        try:
            val = float(q)
            num_cols = filtered.select_dtypes(include=[np.number]).columns
            mask = (filtered[num_cols].round(1) == round(val, 1)).any(axis=1)
            filtered = filtered[mask]
        except ValueError:
            ql = q.lower()
            text_mask = (
                filtered["Cooling_Mode_Label"].str.lower().str.contains(ql, na=False)
                | filtered["Server_ID"].str.lower().str.contains(ql, na=False)
                | filtered["CPU_Socket"].str.lower().str.contains(ql, na=False)
                | filtered["Timestamp"].str.lower().str.contains(ql, na=False)
            )
            filtered = filtered[text_mask]

    total_filtered = len(filtered)
    total_pages = max(1, (total_filtered + page_size - 1) // page_size)
    page = min(page, total_pages)
    start = (page - 1) * page_size
    end = start + page_size
    page_data = filtered.iloc[start:end].replace({np.nan: None})

    records = page_data.to_dict(orient="records")

    return {
        "records": records,
        "total_records": total_records,
        "total_filtered": total_filtered,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
        "columns": list(df.columns),
        "servers": sorted(df["Server_ID"].unique().tolist()),
        "cases": sorted(df["Case_ID"].unique().tolist()),
    }


# ── Dataset stats (rich OCP analytics for Overview & Explorer charts) ─────────
@app.get("/api/dataset/stats")
def get_dataset_stats():
    df = _get_df()
    air_df = df[df["Cooling_Mode"] == 0]
    hyb_df = df[df["Cooling_Mode"] == 1]

    # Temperature distribution comparing Air vs Hybrid on identical bins
    t_min = float(np.floor(df["Temperature"].min()))
    t_max = float(np.ceil(df["Temperature"].max()))
    bins = np.linspace(t_min, t_max, 28)
    air_hist, _ = np.histogram(air_df["Temperature"], bins=bins)
    hyb_hist, _ = np.histogram(hyb_df["Temperature"], bins=bins)
    temp_distribution = [
        {
            "bin": f"{bins[i]:.0f}-{bins[i+1]:.0f}",
            "air": int(air_hist[i]),
            "hybrid": int(hyb_hist[i]),
            "count": int(air_hist[i] + hyb_hist[i]),
        }
        for i in range(len(bins) - 1)
    ]

    # Dynamic histograms for every explorable numeric column
    feature_distributions = {}
    for col in EXPLORABLE_NUMERIC_COLS:
        if col not in df.columns:
            continue
        series = df[col].dropna()
        if len(series) == 0:
            continue
        h, edges = np.histogram(series, bins=22)
        feature_distributions[col] = [
            {"bin": f"{edges[i]:.1f}", "count": int(h[i])}
            for i in range(len(h))
        ]

    # Case-by-case summary (Cases 1-8)
    case_summary = []
    for cid in sorted(df["Case_ID"].unique()):
        sub = df[df["Case_ID"] == cid]
        mode = sub["Cooling_Mode_Label"].iloc[0]
        inlet_sp = int(sub["Inlet_Setpoint_C"].iloc[0])
        dp_sp = int(sub["DP_Setpoint_kPa"].iloc[0])
        case_summary.append({
            "case_id": int(cid),
            "label": f"C{int(cid)} ({'Hyb' if mode == 'hybrid' else 'Air'} {inlet_sp}°C/{dp_sp}kPa)",
            "cooling_mode": mode,
            "inlet_setpoint_c": inlet_sp,
            "dp_setpoint_kpa": dp_sp,
            "avg_temp": round(float(sub["Temperature"].mean()), 2),
            "max_temp": round(float(sub["Temperature"].max()), 2),
            "min_temp": round(float(sub["Temperature"].min()), 2),
            "avg_dimm_temp": round(float(sub["DIMM_Temp_C"].mean()), 2),
            "avg_power": round(float(sub["CPU_Power_W"].mean()), 2),
            "avg_airflow": round(float(sub["Airflow_m3_h"].mean()), 1),
            "avg_hru_power": round(float(sub["HRU_Cooling_Power_W"].mean()), 1),
            "records": int(len(sub)),
        })

    # Per-server thermal spread (Air vs Hybrid mean CPU temp)
    server_summary = []
    for srv in sorted(df["Server_ID"].unique(), key=lambda x: int(x.replace("srv", ""))):
        s_air = air_df[air_df["Server_ID"] == srv]["Temperature"]
        s_hyb = hyb_df[hyb_df["Server_ID"] == srv]["Temperature"]
        server_summary.append({
            "server": srv.upper(),
            "air_avg": round(float(s_air.mean()), 2) if len(s_air) else None,
            "hybrid_avg": round(float(s_hyb.mean()), 2) if len(s_hyb) else None,
        })

    # Load-step profile (0/25/50/75/100%) comparing Air vs Hybrid
    tmp = df.copy()
    tmp["Load_Step"] = (tmp["CPU_Utilization"] / 25.0).round() * 25
    tmp = tmp[tmp["Load_Step"].isin([0, 25, 50, 75, 100])]
    load_step_summary = []
    for step in [0, 25, 50, 75, 100]:
        a = tmp[(tmp["Load_Step"] == step) & (tmp["Cooling_Mode"] == 0)]["Temperature"]
        h = tmp[(tmp["Load_Step"] == step) & (tmp["Cooling_Mode"] == 1)]["Temperature"]
        load_step_summary.append({
            "load_step": f"{int(step)}%" if step > 0 else "Idle",
            "air_avg": round(float(a.mean()), 1) if len(a) else None,
            "air_max": round(float(a.max()), 1) if len(a) else None,
            "hybrid_avg": round(float(h.mean()), 1) if len(h) else None,
            "hybrid_max": round(float(h.max()), 1) if len(h) else None,
        })

    # Balanced scatter samples (180 air + 180 hybrid) for crisp visuals
    air_sample = air_df.sample(n=min(180, len(air_df)), random_state=42)
    hyb_sample = hyb_df.sample(n=min(180, len(hyb_df)), random_state=42)

    power_vs_temp_air = [
        {"power": round(float(r["CPU_Power_W"]), 1), "util": round(float(r["CPU_Utilization"]), 1), "temp": round(float(r["Temperature"]), 1), "case_id": int(r["Case_ID"])}
        for _, r in air_sample.iterrows()
    ]
    power_vs_temp_hybrid = [
        {"power": round(float(r["CPU_Power_W"]), 1), "util": round(float(r["CPU_Utilization"]), 1), "temp": round(float(r["Temperature"]), 1), "case_id": int(r["Case_ID"])}
        for _, r in hyb_sample.iterrows()
    ]

    # Sample records for Overview table
    sample_combined = pd.concat([
        air_df.sample(n=5, random_state=42),
        hyb_df.sample(n=5, random_state=42),
    ]).sort_values("Case_ID")
    sample_records = [
        {
            "case_id": int(r["Case_ID"]),
            "cooling_mode": r["Cooling_Mode_Label"],
            "server": r["Server_ID"].upper(),
            "socket": r["CPU_Socket"].upper(),
            "cpu": round(float(r["CPU_Utilization"]), 1),
            "power": round(float(r["CPU_Power_W"]), 1),
            "ambient": round(float(r["Ambient_Temperature_C"]), 1),
            "temp": round(float(r["Temperature"]), 1),
            "status": "normal" if r["Temperature"] < 60 else "warning" if r["Temperature"] < 80 else "critical",
        }
        for _, r in sample_combined.iterrows()
    ]

    # Correlation matrix across numeric explorable columns
    corr_cols = [c for c in EXPLORABLE_NUMERIC_COLS if c in df.columns]
    corr = df[corr_cols].corr().round(3)
    correlation = corr.to_dict()

    # Descriptive stats
    desc = df[corr_cols].describe().round(3)
    desc_dict = {col: desc[col].to_dict() for col in desc.columns}

    return {
        "temperature_distribution": temp_distribution,
        "feature_distributions": feature_distributions,
        "case_summary": case_summary,
        "server_summary": server_summary,
        "load_step_summary": load_step_summary,
        "power_vs_temp_air": power_vs_temp_air,
        "power_vs_temp_hybrid": power_vs_temp_hybrid,
        "sample_records": sample_records,
        "correlation": correlation,
        "descriptive_stats": desc_dict,
        "missing_values": df[corr_cols].isnull().sum().to_dict(),
        "columns": corr_cols,
    }
