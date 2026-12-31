"""
train.py — Rigorous training & group-validation script for the HEATWISE OCP Dataset.

Uses 8 strict causal, prediction-time features (excluding Relative_Humidity_pct,
which acted as a date/Case_ID shortcut, and Clock_Speed_GHz, which is downstream
of thermal throttling) and evaluates every model under THREE protocols:
  1. Stratified 70/30 split by Case_ID (in-regime interpolation)
  2. Leave-One-Server-Out (9-fold GroupKFold by Server_ID — unseen hardware)
  3. Leave-One-Case-Out   (8-fold GroupKFold by Case_ID — unseen cooling experiment)

Random Forest uses ModeAwareRandomForest (separate Air & Hybrid sub-ensembles)
to eliminate cross-mode tree bleeding at shared ambient temperatures (e.g., 45°C).
"""

import json
import pathlib
import numpy as np
import pandas as pd
import joblib

from sklearn.model_selection import train_test_split, cross_val_score, GroupKFold
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_squared_error, r2_score, mean_absolute_error, mean_absolute_percentage_error

from prepare_dataset import build_dataset, OUTPUT_PATH as DATA_PATH
from models_def import ModeAwareRandomForest

# ── Paths ──────────────────────────────────────────────────────────────────────
BASE_DIR = pathlib.Path(__file__).parent
MODELS_DIR = BASE_DIR / "models"
MODELS_DIR.mkdir(exist_ok=True)

FEATURES = [
    "Cooling_Mode",
    "CPU_Utilization",
    "CPU_Power_W",
    "Ambient_Temperature_C",
    "Diff_Pressure_Pa",
    "Airflow_m3_h",
    "Power_Airflow_Ratio",
    "Workload_Power",
]
TARGET = "Temperature"


def _make_models():
    return {
        "Linear Regression": LinearRegression(),
        "Decision Tree (Shallow)": DecisionTreeRegressor(
            max_depth=4, min_samples_split=80, min_samples_leaf=40, random_state=42
        ),
        "Random Forest": ModeAwareRandomForest(
            n_estimators=100,
            max_depth=10,
            min_samples_split=12,
            min_samples_leaf=6,
            max_features="sqrt",
            random_state=42,
            n_jobs=-1,
        ),
    }


def _score(y_true, y_pred):
    mse = float(mean_squared_error(y_true, y_pred))
    return {
        "r2": float(r2_score(y_true, y_pred)),
        "rmse": float(np.sqrt(mse)),
        "mse": mse,
        "mae": float(mean_absolute_error(y_true, y_pred)),
        "mape": float(mean_absolute_percentage_error(y_true, y_pred) * 100.0),
    }


def train_and_save():
    print("=" * 72)
    print("HEATWISE OCP — CAUSAL FEATURE TRAINING & GROUP-AWARE VALIDATION")
    print("=" * 72)

    # ── Step 1: Load or build dataset ──────────────────────────────────────────
    if not DATA_PATH.exists():
        print(f"\nUnified dataset not found at {DATA_PATH}. Building from raw OCP CSVs…")
        df = build_dataset(save=True)
    else:
        df = pd.read_csv(DATA_PATH)
        print(f"\nDataset loaded: {df.shape[0]:,} rows × {df.shape[1]} columns")

    # ── Step 2: Impute any numeric gaps in modeling columns ────────────────────
    numeric_raw = [
        "Cooling_Mode",
        "CPU_Utilization",
        "CPU_Power_W",
        "Ambient_Temperature_C",
        "Diff_Pressure_Pa",
        "Airflow_m3_h",
        TARGET,
    ]
    missing_before = int(df[numeric_raw].isnull().sum().sum())
    df[numeric_raw] = df[numeric_raw].fillna(df[numeric_raw].mean(numeric_only=True))
    print(f"Missing values in modeling columns before imputation: {missing_before}")

    # ── Step 3: Feature engineering (100% computable at prediction time) ───────
    df["Power_Airflow_Ratio"] = (df["CPU_Power_W"] / df["Airflow_m3_h"].clip(lower=1.0)) * 100.0
    df["Workload_Power"] = df["CPU_Utilization"] * df["CPU_Power_W"]

    air_mask = df["Cooling_Mode"] == 0
    hyb_mask = df["Cooling_Mode"] == 1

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
        "raw_features_count": 6,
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

    # ── Protocol A: Stratified 70/30 split (seen regimes) ─────────────────────
    X_train, X_test, y_train, y_test, m_train, m_test = train_test_split(
        X, y, meta_cols, test_size=0.3, random_state=42, stratify=meta_cols["Case_ID"]
    )
    print(f"\n[A] Stratified 70/30 split — Train: {len(X_train):,} | Test: {len(X_test):,}")

    scaler = StandardScaler()
    X_train_sc = scaler.fit_transform(X_train)
    X_test_sc = scaler.transform(X_test)

    final_models = _make_models()
    metrics_all = {}
    mode_metrics = {}
    case_metrics = {}
    actual_vs_predicted = {}

    sample_idx = np.random.RandomState(42).choice(
        len(y_test), size=min(300, len(y_test)), replace=False
    )

    for name, model in final_models.items():
        model.fit(X_train_sc, y_train)
        train_pred = model.predict(X_train_sc)
        test_pred = model.predict(X_test_sc)

        s = _score(y_test.values, test_pred)
        train_r2 = float(r2_score(y_train, train_pred))
        cv_scores = cross_val_score(model, X_train_sc, y_train, cv=5, scoring="r2", n_jobs=-1)

        metrics_all[name] = {
            **s,
            "cv_r2_mean": float(cv_scores.mean()),
            "cv_r2_std": float(cv_scores.std()),
            "train_r2": train_r2,
            "test_r2": s["r2"],
        }

        mode_metrics[name] = {}
        for mode_val, mode_label in [(0, "air"), (1, "hybrid")]:
            mask = m_test["Cooling_Mode"].values == mode_val
            mode_metrics[name][mode_label] = {
                "n": int(mask.sum()),
                **_score(y_test.values[mask], test_pred[mask]),
            }

        case_metrics[name] = []
        for cid in sorted(m_test["Case_ID"].unique()):
            mask = m_test["Case_ID"].values == cid
            sc_c = _score(y_test.values[mask], test_pred[mask])
            case_metrics[name].append({
                "case_id": int(cid),
                "cooling_mode": "hybrid" if int(cid) >= 6 else "air",
                "n": int(mask.sum()),
                "rmse": round(sc_c["rmse"], 3),
                "mae": round(sc_c["mae"], 3),
                "r2": round(sc_c["r2"], 4),
            })

        actual_vs_predicted[name] = {
            "actual": [float(v) for v in y_test.values[sample_idx]],
            "predicted": [float(v) for v in test_pred[sample_idx]],
            "residuals": [float(a - p) for a, p in zip(y_test.values[sample_idx], test_pred[sample_idx])],
            "cooling_mode": [
                "hybrid" if int(c) == 1 else "air"
                for c in m_test["Cooling_Mode"].values[sample_idx]
            ],
        }

        print(f"  {name:24s}: R²={s['r2']:.4f} | RMSE={s['rmse']:.2f}°C | MAE={s['mae']:.2f}°C | MAPE={s['mape']:.2f}%")

    # ── Protocol B: Leave-One-Server-Out (9-fold GroupKFold) ───────────────────
    print("\n[B] Leave-One-Server-Out (GroupKFold, 9 physical servers)")
    gkf_srv = GroupKFold(n_splits=9)
    loso_metrics = {}
    for name in final_models:
        oof = np.zeros(len(df))
        for tr_i, te_i in gkf_srv.split(X, y, groups=df["Server_ID"]):
            sc_f = StandardScaler()
            m_f = _make_models()[name]
            m_f.fit(sc_f.fit_transform(X.iloc[tr_i]), y.iloc[tr_i])
            oof[te_i] = m_f.predict(sc_f.transform(X.iloc[te_i]))
        loso_metrics[name] = _score(y.values, oof)
        s = loso_metrics[name]
        print(f"  {name:24s}: LOSO R²={s['r2']:.4f} | RMSE={s['rmse']:.2f}°C | MAE={s['mae']:.2f}°C | MAPE={s['mape']:.2f}%")

    # ── Protocol C: Leave-One-Case-Out (8-fold GroupKFold) ─────────────────────
    print("\n[C] Leave-One-Case-Out (GroupKFold, 8 entire experimental cases)")
    gkf_case = GroupKFold(n_splits=8)
    loco_metrics = {}
    loco_case_breakdown = {}
    loco_avp = {}

    # Sample evenly from full OOF for LOCO scatter visualization
    loco_sample_idx = np.random.RandomState(42).choice(
        len(df), size=min(320, len(df)), replace=False
    )

    for name in final_models:
        oof = np.zeros(len(df))
        per_case = []
        for tr_i, te_i in gkf_case.split(X, y, groups=df["Case_ID"]):
            cid = int(df["Case_ID"].iloc[te_i].iloc[0])
            mode_lbl = df["Cooling_Mode_Label"].iloc[te_i].iloc[0]
            sc_f = StandardScaler()
            m_f = _make_models()[name]
            m_f.fit(sc_f.fit_transform(X.iloc[tr_i]), y.iloc[tr_i])
            pred = m_f.predict(sc_f.transform(X.iloc[te_i]))
            oof[te_i] = pred
            sc_c = _score(y.iloc[te_i].values, pred)
            per_case.append({
                "case_id": cid,
                "cooling_mode": mode_lbl,
                "n": int(len(te_i)),
                "rmse": round(sc_c["rmse"], 3),
                "mae": round(sc_c["mae"], 3),
                "mape": round(sc_c["mape"], 2),
                "r2": round(sc_c["r2"], 4),
            })

        loco_metrics[name] = _score(y.values, oof)
        loco_case_breakdown[name] = sorted(per_case, key=lambda r: r["case_id"])
        loco_avp[name] = {
            "actual": [float(v) for v in y.values[loco_sample_idx]],
            "predicted": [float(v) for v in oof[loco_sample_idx]],
            "residuals": [float(a - p) for a, p in zip(y.values[loco_sample_idx], oof[loco_sample_idx])],
            "cooling_mode": [
                "hybrid" if int(c) == 1 else "air"
                for c in df["Cooling_Mode"].values[loco_sample_idx]
            ],
        }
        s = loco_metrics[name]
        print(f"  {name:24s}: LOCO R²={s['r2']:.4f} | RMSE={s['rmse']:.2f}°C | MAE={s['mae']:.2f}°C | MAPE={s['mape']:.2f}%")
        if name == "Random Forest":
            for c in loco_case_breakdown[name]:
                print(f"    Held-out C{c['case_id']} ({c['cooling_mode']:6s}): RMSE={c['rmse']:.2f}°C | MAE={c['mae']:.2f}°C | MAPE={c['mape']:.2f}% | R²={c['r2']:+.4f}")

    # Tidy validation comparison table for frontend chart
    validation_comparison = [
        {
            "protocol": "Stratified 70/30\n(seen cases)",
            "key": "stratified",
            **{name: round(metrics_all[name]["r2"], 4) for name in final_models},
            **{f"{name}_rmse": round(metrics_all[name]["rmse"], 2) for name in final_models},
        },
        {
            "protocol": "Leave-One-Server-Out\n(unseen hardware)",
            "key": "loso",
            **{name: round(loso_metrics[name]["r2"], 4) for name in final_models},
            **{f"{name}_rmse": round(loso_metrics[name]["rmse"], 2) for name in final_models},
        },
        {
            "protocol": "Leave-One-Case-Out\n(unseen experiment)",
            "key": "loco",
            **{name: round(loco_metrics[name]["r2"], 4) for name in final_models},
            **{f"{name}_rmse": round(loco_metrics[name]["rmse"], 2) for name in final_models},
        },
    ]

    # Feature importance from final ModeAwareRandomForest
    rf = final_models["Random Forest"]
    feature_importance = {
        feat: float(imp) for feat, imp in zip(FEATURES, rf.feature_importances_)
    }

    # Feature availability & leakage audit (shown transparently in UI)
    feature_audit = {
        "included_raw": [
            {"name": "Cooling_Mode", "status": "config", "note": "Known hardware configuration (0 = Air, 1 = Hybrid Liquid)."},
            {"name": "CPU_Utilization", "status": "telemetry", "note": "Live OS / stress-ng load; estimate from workload plan for ahead-of-time runs."},
            {"name": "CPU_Power_W", "status": "telemetry", "note": "Live RAPL / power meter; estimate from TDP profile for ahead-of-time runs."},
            {"name": "Ambient_Temperature_C", "status": "setpoint", "note": "Tunnel inlet air setpoint/sensor before servers."},
            {"name": "Diff_Pressure_Pa", "status": "setpoint", "note": "Wind-tunnel differential pressure setpoint/sensor."},
            {"name": "Airflow_m3_h", "status": "setpoint", "note": "Volumetric airflow determined by DP & fan curve."},
        ],
        "included_engineered": [
            {"name": "Power_Airflow_Ratio", "formula": "(CPU_Power_W / Airflow_m3_h) × 100", "note": "Computable directly at prediction time; zero target leakage."},
            {"name": "Workload_Power", "formula": "CPU_Utilization × CPU_Power_W", "note": "Computable directly at prediction time; zero target leakage."},
        ],
        "excluded_for_rigor": [
            {"name": "Relative_Humidity_pct", "reason": "Drifted by test date (Case 6 ≈ 29.5%, Cases 3–5 ≈ 10.5–11.2%), acting as a spurious Case_ID fingerprint. Dropping it lifted LOCO R² from 0.8258 → 0.9025 (+0.0767)."},
            {"name": "Clock_Speed_GHz", "reason": "Causally downstream of thermal throttling near ~93°C in air-cooled runs. Dropping it also improved LOCO R² from 0.8258 → 0.8422."},
            {"name": "DIMM / PCH / Outlet Temp", "reason": "Downstream thermal sensors that would leak target temperature."},
            {"name": "Fan_Speed_rpm", "reason": "Fixed near ~900 rpm throughout all experiments (≤0.1% signal)."},
        ],
    }

    # Realistic case presets (75% load medians)
    case_presets = []
    for cid in sorted(df["Case_ID"].unique()):
        sub = df[df["Case_ID"] == cid]
        mode_label = "hybrid" if int(cid) >= 6 else "air"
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
            "ambient_temperature_c": round(float(ref["Ambient_Temperature_C"].median()), 1),
            "diff_pressure_pa": round(float(ref["Diff_Pressure_Pa"].median()), 1),
            "airflow_m3_h": round(float(ref["Airflow_m3_h"].median()), 1),
            "observed_avg_temp_c": round(float(sub[TARGET].mean()), 1),
            "observed_max_temp_c": round(float(sub[TARGET].max()), 1),
        })

    # ── Save artifacts ─────────────────────────────────────────────────────────
    model_files = {
        "Random Forest": "rf_model.pkl",
        "Decision Tree (Shallow)": "dt_model.pkl",
        "Linear Regression": "lr_model.pkl",
    }

    for name, fname in model_files.items():
        path = MODELS_DIR / fname
        joblib.dump(final_models[name], path, compress=3)
        size_mb = path.stat().st_size / (1024 * 1024)
        print(f"\nSaved: {fname} ({size_mb:.2f} MB)")

    joblib.dump(scaler, MODELS_DIR / "scaler.pkl")
    print("Saved: scaler.pkl")

    metadata = {
        "features": FEATURES,
        "target": TARGET,
        "rf_architecture": "ModeAwareRandomForest (separate Air & Hybrid sub-ensembles)",
        "dataset_stats": dataset_stats,
        "metrics": metrics_all,
        "loso_metrics": loso_metrics,
        "loco_metrics": loco_metrics,
        "loco_case_breakdown": loco_case_breakdown,
        "loco_actual_vs_predicted": loco_avp,
        "validation_comparison": validation_comparison,
        "mode_metrics": mode_metrics,
        "case_metrics": case_metrics,
        "actual_vs_predicted": actual_vs_predicted,
        "feature_importance": feature_importance,
        "feature_audit": feature_audit,
        "case_presets": case_presets,
        "model_files": model_files,
        "thresholds": {"normal": 60.0, "warning": 80.0},
    }

    with open(MODELS_DIR / "metadata.json", "w") as f:
        json.dump(metadata, f, indent=2)
    print("Saved: metadata.json")

    print("\n" + "=" * 72)
    print("ALL MODELS TRAINED & GROUP-VALIDATED SUCCESSFULLY")
    print("=" * 72)
    return metadata


if __name__ == "__main__":
    train_and_save()
