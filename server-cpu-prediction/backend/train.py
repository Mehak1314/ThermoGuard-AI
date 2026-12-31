"""
train.py — Reproducible training script for the HEATWISE OCP Winterfell Dataset
Trains Linear Regression, Decision Tree (Shallow), and Random Forest regressors
to predict per-CPU temperature (°C) under air and hybrid two-phase liquid cooling.
"""

import sys
import json
import pathlib
import numpy as np
import pandas as pd
import joblib

from sklearn.model_selection import train_test_split, cross_val_score
from sklearn.preprocessing import StandardScaler
from sklearn.ensemble import RandomForestRegressor
from sklearn.tree import DecisionTreeRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_squared_error, r2_score, mean_absolute_percentage_error

from prepare_dataset import build_dataset, OUTPUT_PATH as DATA_PATH

# ── Paths ──────────────────────────────────────────────────────────────────────
BASE_DIR = pathlib.Path(__file__).parent
MODELS_DIR = BASE_DIR / "models"
MODELS_DIR.mkdir(exist_ok=True)

FEATURES = [
    "Cooling_Mode",
    "CPU_Utilization",
    "CPU_Power_W",
    "Clock_Speed_GHz",
    "Ambient_Temperature_C",
    "Diff_Pressure_Pa",
    "Airflow_m3_h",
    "Relative_Humidity_pct",
    "Power_Airflow_Ratio",
    "Workload_Power",
]
TARGET = "Temperature"


def train_and_save():
    print("=" * 68)
    print("HEATWISE OCP SERVER CPU TEMPERATURE PREDICTION — MODEL TRAINING")
    print("=" * 68)

    # ── Step 1: Load or build dataset ──────────────────────────────────────────
    if not DATA_PATH.exists():
        print(f"\nUnified dataset not found at {DATA_PATH}. Building from raw OCP CSVs…")
        df = build_dataset(save=True)
    else:
        df = pd.read_csv(DATA_PATH)
        print(f"\nDataset loaded: {df.shape[0]:,} rows × {df.shape[1]} columns")

    # ── Step 2: Fill any remaining numeric gaps in modeling columns ───────────
    numeric_raw = [
        "Cooling_Mode",
        "CPU_Utilization",
        "CPU_Power_W",
        "Clock_Speed_GHz",
        "Ambient_Temperature_C",
        "Diff_Pressure_Pa",
        "Airflow_m3_h",
        "Relative_Humidity_pct",
        TARGET,
    ]
    missing_before = int(df[numeric_raw].isnull().sum().sum())
    df[numeric_raw] = df[numeric_raw].fillna(df[numeric_raw].mean(numeric_only=True))
    print(f"Missing values in modeling columns before imputation: {missing_before}")

    # ── Step 3: Feature engineering ────────────────────────────────────────────
    df["Power_Airflow_Ratio"] = (df["CPU_Power_W"] / df["Airflow_m3_h"].clip(lower=1.0)) * 100.0
    df["Workload_Power"] = df["CPU_Utilization"] * df["CPU_Power_W"]

    # Track per-mode subsets
    air_mask = df["Cooling_Mode"] == 0
    hyb_mask = df["Cooling_Mode"] == 1

    # Compute rich dataset statistics
    dataset_stats = {
        "dataset_name": "HEATWISE OCP Winterfell (RISE ICE Datacenter)",
        "source_file": "server_cpu_ocp_heatwise.csv",
        "paper_doi": "10.1016/j.csite.2026.107650",
        "total_records": int(len(df)),
        "air_records": int(air_mask.sum()),
        "hybrid_records": int(hyb_mask.sum()),
        "servers_count": int(df["Server_ID"].nunique()),
        "cases_count": int(df["Case_ID"].nunique()),
        "avg_temperature": float(df[TARGET].mean()),
        "max_temperature": float(df[TARGET].max()),
        "min_temperature": float(df[TARGET].min()),
        "air_avg_temp": float(df.loc[air_mask, TARGET].mean()),
        "air_max_temp": float(df.loc[air_mask, TARGET].max()),
        "air_min_temp": float(df.loc[air_mask, TARGET].min()),
        "hybrid_avg_temp": float(df.loc[hyb_mask, TARGET].mean()),
        "hybrid_max_temp": float(df.loc[hyb_mask, TARGET].max()),
        "hybrid_min_temp": float(df.loc[hyb_mask, TARGET].min()),
        "avg_cpu_utilization": float(df["CPU_Utilization"].mean()),
        "avg_cpu_power_w": float(df["CPU_Power_W"].mean()),
        "avg_dimm_temp": float(df["DIMM_Temp_C"].mean()),
        "missing_values": 0,
        "features_count": len(FEATURES),
        "raw_features_count": 8,
        "engineered_features_count": 2,
        "feature_ranges": {
            col: {
                "min": float(df[col].min()),
                "max": float(df[col].max()),
                "mean": float(df[col].mean()),
                "std": float(df[col].std()),
            }
            for col in FEATURES + [TARGET]
        },
        "correlation_with_target": {
            col: float(df[col].corr(df[TARGET])) for col in FEATURES
        },
    }

    X = df[FEATURES]
    y = df[TARGET]
    meta_cols = df[["Case_ID", "Cooling_Mode", "Server_ID"]].copy()

    # ── Step 4: Stratified train-test split (70/30, stratified by Case_ID) ────
    X_train, X_test, y_train, y_test, m_train, m_test = train_test_split(
        X, y, meta_cols, test_size=0.3, random_state=42, stratify=meta_cols["Case_ID"]
    )
    print(f"Train: {X_train.shape[0]:,} | Test: {X_test.shape[0]:,} (stratified by Case_ID)")

    # ── Step 5: Feature scaling (fit on train only) ────────────────────────────
    scaler = StandardScaler()
    X_train_sc = scaler.fit_transform(X_train)
    X_test_sc = scaler.transform(X_test)

    # ── Step 6: Model definitions ──────────────────────────────────────────────
    models_def = {
        "Linear Regression": LinearRegression(),
        "Decision Tree (Shallow)": DecisionTreeRegressor(
            max_depth=4, min_samples_split=80, min_samples_leaf=40, random_state=42
        ),
        "Random Forest": RandomForestRegressor(
            n_estimators=200,
            max_depth=14,
            min_samples_split=6,
            min_samples_leaf=3,
            max_features="sqrt",
            random_state=42,
            n_jobs=-1,
        ),
    }

    metrics_all = {}
    actual_vs_predicted = {}
    mode_metrics = {}
    case_metrics = {}

    sample_idx = np.random.RandomState(42).choice(
        len(y_test), size=min(300, len(y_test)), replace=False
    )

    for name, model in models_def.items():
        print(f"\nTraining: {name} …")
        model.fit(X_train_sc, y_train)

        train_pred = model.predict(X_train_sc)
        test_pred = model.predict(X_test_sc)

        train_r2 = float(r2_score(y_train, train_pred))
        test_r2 = float(r2_score(y_test, test_pred))
        mse = float(mean_squared_error(y_test, test_pred))
        rmse = float(np.sqrt(mse))
        mape = float(mean_absolute_percentage_error(y_test, test_pred) * 100.0)
        mae = float(np.mean(np.abs(y_test.values - test_pred)))

        # 5-fold CV on training data
        cv_scores = cross_val_score(model, X_train_sc, y_train, cv=5, scoring="r2", n_jobs=-1)
        cv_mean = float(cv_scores.mean())
        cv_std = float(cv_scores.std())

        metrics_all[name] = {
            "r2": test_r2,
            "rmse": rmse,
            "mse": mse,
            "mae": mae,
            "mape": mape,
            "cv_r2_mean": cv_mean,
            "cv_r2_std": cv_std,
            "train_r2": train_r2,
            "test_r2": test_r2,
        }

        # Per-cooling-mode evaluation
        mode_metrics[name] = {}
        for mode_val, mode_label in [(0, "air"), (1, "hybrid")]:
            mask = (m_test["Cooling_Mode"].values == mode_val)
            yt = y_test.values[mask]
            yp = test_pred[mask]
            mode_metrics[name][mode_label] = {
                "n": int(mask.sum()),
                "r2": float(r2_score(yt, yp)),
                "rmse": float(np.sqrt(mean_squared_error(yt, yp))),
                "mae": float(np.mean(np.abs(yt - yp))),
                "mape": float(mean_absolute_percentage_error(yt, yp) * 100.0),
            }

        # Per-case evaluation
        case_metrics[name] = []
        for cid in sorted(m_test["Case_ID"].unique()):
            mask = (m_test["Case_ID"].values == cid)
            yt = y_test.values[mask]
            yp = test_pred[mask]
            case_metrics[name].append({
                "case_id": int(cid),
                "cooling_mode": "hybrid" if int(cid) >= 6 else "air",
                "n": int(mask.sum()),
                "rmse": round(float(np.sqrt(mean_squared_error(yt, yp))), 3),
                "mae": round(float(np.mean(np.abs(yt - yp))), 3),
                "r2": round(float(r2_score(yt, yp)), 4),
            })

        # Sample actual vs predicted (include cooling_mode for color-coding in UI)
        actual_vs_predicted[name] = {
            "actual": [float(v) for v in y_test.values[sample_idx]],
            "predicted": [float(v) for v in test_pred[sample_idx]],
            "residuals": [float(a - p) for a, p in zip(y_test.values[sample_idx], test_pred[sample_idx])],
            "cooling_mode": [
                "hybrid" if int(c) == 1 else "air"
                for c in m_test["Cooling_Mode"].values[sample_idx]
            ],
        }

        print(
            f"  Test R²={test_r2:.4f}  RMSE={rmse:.2f}°C  MAE={mae:.2f}°C  "
            f"MAPE={mape:.2f}%  CV R²={cv_mean:.4f}±{cv_std:.4f}"
        )
        print(
            f"    Air RMSE={mode_metrics[name]['air']['rmse']:.2f}°C  |  "
            f"Hybrid RMSE={mode_metrics[name]['hybrid']['rmse']:.2f}°C"
        )

    # Feature importance from Random Forest
    rf = models_def["Random Forest"]
    feature_importance = {
        feat: float(imp) for feat, imp in zip(FEATURES, rf.feature_importances_)
    }

    # Precompute realistic case presets from actual experimental medians
    case_presets = []
    for cid in sorted(df["Case_ID"].unique()):
        sub = df[df["Case_ID"] == cid]
        mode_label = "hybrid" if int(cid) >= 6 else "air"
        # Pick representative 75% load rows for preset reference
        high_sub = sub[(sub["CPU_Utilization"] >= 65) & (sub["CPU_Utilization"] <= 85)]
        ref = high_sub if len(high_sub) > 0 else sub
        case_presets.append({
            "case_id": int(cid),
            "label": f"Case {int(cid)} · {'Hybrid' if mode_label == 'hybrid' else 'Air'} {int(sub['Inlet_Setpoint_C'].iloc[0])}°C",
            "cooling_mode": 1 if mode_label == "hybrid" else 0,
            "cooling_mode_label": mode_label,
            "inlet_setpoint_c": int(sub["Inlet_Setpoint_C"].iloc[0]),
            "dp_setpoint_kpa": int(sub["DP_Setpoint_kPa"].iloc[0]),
            "cpu_utilization": round(float(ref["CPU_Utilization"].median()), 1),
            "cpu_power_w": round(float(ref["CPU_Power_W"].median()), 1),
            "clock_speed_ghz": round(float(ref["Clock_Speed_GHz"].median()), 2),
            "ambient_temperature_c": round(float(ref["Ambient_Temperature_C"].median()), 1),
            "diff_pressure_pa": round(float(ref["Diff_Pressure_Pa"].median()), 1),
            "airflow_m3_h": round(float(ref["Airflow_m3_h"].median()), 1),
            "relative_humidity_pct": round(float(ref["Relative_Humidity_pct"].median()), 1),
            "observed_avg_temp_c": round(float(sub[TARGET].mean()), 1),
            "observed_max_temp_c": round(float(sub[TARGET].max()), 1),
        })

    # ── Step 7: Save artifacts ─────────────────────────────────────────────────
    model_files = {
        "Random Forest": "rf_model.pkl",
        "Decision Tree (Shallow)": "dt_model.pkl",
        "Linear Regression": "lr_model.pkl",
    }

    for name, fname in model_files.items():
        joblib.dump(models_def[name], MODELS_DIR / fname)
        print(f"Saved: {fname}")

    joblib.dump(scaler, MODELS_DIR / "scaler.pkl")
    print("Saved: scaler.pkl")

    metadata = {
        "features": FEATURES,
        "target": TARGET,
        "dataset_stats": dataset_stats,
        "metrics": metrics_all,
        "mode_metrics": mode_metrics,
        "case_metrics": case_metrics,
        "actual_vs_predicted": actual_vs_predicted,
        "feature_importance": feature_importance,
        "case_presets": case_presets,
        "model_files": model_files,
        "thresholds": {"normal": 60.0, "warning": 80.0},
    }

    with open(MODELS_DIR / "metadata.json", "w") as f:
        json.dump(metadata, f, indent=2)
    print("Saved: metadata.json")

    print("\n" + "=" * 68)
    print("ALL MODELS TRAINED AND SAVED SUCCESSFULLY")
    print("=" * 68)
    return metadata


if __name__ == "__main__":
    train_and_save()
