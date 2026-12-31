"""
prepare_dataset.py — Builds the unified per-CPU ML-ready dataset from the
HEATWISE OCP Winterfell experimental dataset (RISE ICE datacenter, Lulea, Sweden).

Inputs (in ../data/heatwise_ocp/):
  - ocp_air_cooling_5min.csv
  - ocp_hybrid_cooling_5min.csv
  - ocp_hybrid_cpu_core_frequency_5min.csv
  - CASES.csv

Output:
  - ../data/server_cpu_ocp_heatwise.csv
"""

import pathlib
import numpy as np
import pandas as pd

BASE_DIR = pathlib.Path(__file__).parent
DATA_DIR = BASE_DIR.parent / "data"
RAW_DIR = DATA_DIR / "heatwise_ocp"
OUTPUT_PATH = DATA_DIR / "server_cpu_ocp_heatwise.csv"


def build_dataset(save: bool = True) -> pd.DataFrame:
    air_path = RAW_DIR / "ocp_air_cooling_5min.csv"
    hyb_path = RAW_DIR / "ocp_hybrid_cooling_5min.csv"
    hfreq_path = RAW_DIR / "ocp_hybrid_cpu_core_frequency_5min.csv"
    cases_path = RAW_DIR / "CASES.csv"

    for p in (air_path, hyb_path, hfreq_path, cases_path):
        if not p.exists():
            raise FileNotFoundError(f"Missing raw HEATWISE OCP file: {p}")

    air = pd.read_csv(air_path)
    hyb = pd.read_csv(hyb_path)
    hfreq = pd.read_csv(hfreq_path)
    cases = pd.read_csv(cases_path)

    case_lookup = cases.set_index("case_id").to_dict(orient="index")

    parts = []
    for mode, df, freq_df in [("air", air, None), ("hybrid", hyb, hfreq)]:
        is_hybrid = 1 if mode == "hybrid" else 0

        for srv in range(1, 10):
            util_col = f"cpu_utilisation_pct__srv{srv}"
            # Note: In the source spreadsheets, `cpu_utilisation_pct__mean` is exactly
            # 2.0 * mean(cpu_utilisation_pct__srv1..9) (matching the 0/25/50/75/100%
            # stress-ng physical-core load steps on hyperthreaded dual-socket Xeon servers).
            # For hybrid srv1, utilisation is missing in ocp_hybrid_cooling_5min.csv
            # and recovered from ocp_hybrid_cpu_core_frequency_5min.csv.
            if util_col in df.columns:
                util_series = df[util_col].astype(float) * 2.0
            elif freq_df is not None and util_col in freq_df.columns:
                util_series = freq_df[util_col].astype(float) * 2.0
            else:
                util_series = pd.Series(np.nan, index=df.index)

            dimm_cols = [c for c in df.columns if c.startswith(f"dimm_temp_C__srv{srv}_sensor")]
            fan_cols = [c for c in df.columns if c.startswith(f"server_fan_speed_rpm__srv{srv}_fan")]
            dimm_mean = df[dimm_cols].mean(axis=1)
            fan_mean = df[fan_cols].mean(axis=1)

            for cpu in (1, 2):
                freq_col = f"cpu_freq_Hz__srv{srv}_cpu{cpu}_mean"
                if freq_col in df.columns:
                    freq_ghz = df[freq_col].astype(float) / 1e9
                else:
                    freq_ghz = pd.Series(np.nan, index=df.index)

                part = pd.DataFrame({
                    "Timestamp": df["time_local"],
                    "Case_ID": df["case_id"],
                    "Cooling_Mode": is_hybrid,
                    "Cooling_Mode_Label": mode,
                    "Server_ID": f"srv{srv}",
                    "CPU_Socket": f"cpu{cpu}",
                    "CPU_Utilization": util_series.values,
                    "CPU_Power_W": df[f"cpu_power_W__srv{srv}_cpu{cpu}"].values,
                    "Clock_Speed_GHz": freq_ghz.values,
                    "Ambient_Temperature_C": df["server_inlet_air_temp_tunnel_C"].values,
                    "Server_Inlet_Temp_C": df[f"server_inlet_temp_C__srv{srv}"].values,
                    "Diff_Pressure_Pa": df["tunnel_diff_pressure_WT3_SA3_Pa"].values,
                    "Airflow_m3_h": df["tunnel_airflow_m3_h"].values,
                    "Relative_Humidity_pct": (df["tunnel_relative_humidity_fraction"] * 100.0).values,
                    "Fan_Speed_rpm": fan_mean.values,
                    "DIMM_Temp_C": dimm_mean.values,
                    "PCH_Temp_C": df[f"pch_temp_C__srv{srv}"].values,
                    "Server_Outlet_Temp_C": df[f"server_outlet_temp_C__srv{srv}"].values,
                    "HRU_Cooling_Power_W": (
                        df["hru_water_side_cooling_power_W"].values if is_hybrid else 0.0
                    ),
                    "HRU_Vapor_Temp_C": (
                        df["hru_vapor_temp_C"].values if is_hybrid else np.nan
                    ),
                    "Temperature": df[f"cpu_temp_C__srv{srv}_cpu{cpu}"].values,
                })
                parts.append(part)

    full = pd.concat(parts, ignore_index=True)

    # Keep only labeled steady-state experimental cases (1-8) and drop rows where
    # core telemetry or target temperature is missing (e.g., offline server in final 15 rows of Case 5).
    clean = full.dropna(
        subset=["Case_ID", "Temperature", "CPU_Utilization", "CPU_Power_W", "Ambient_Temperature_C"]
    ).copy()
    clean["Case_ID"] = clean["Case_ID"].astype(int)

    # Attach experimental case setpoints from CASES.csv
    clean["Inlet_Setpoint_C"] = clean["Case_ID"].map(lambda cid: case_lookup[cid]["inlet_setpoint_C"])
    clean["DP_Setpoint_kPa"] = clean["Case_ID"].map(lambda cid: case_lookup[cid]["dp_setpoint_kPa"])
    clean["Vapor_Setpoint_C"] = clean["Case_ID"].map(lambda cid: case_lookup[cid]["vapor_setpoint_C"])

    # Impute missing Clock_Speed_GHz (server 1 in hybrid runs has no frequency sensor)
    # using the mean frequency of the same (Case_ID, rounded utilization bucket) so the
    # imputed values reflect the actual load step and cooling mode.
    clean["_util_bucket"] = (clean["CPU_Utilization"] / 25.0).round() * 25.0
    group_means = clean.groupby(["Case_ID", "_util_bucket"])["Clock_Speed_GHz"].transform("mean")
    mode_means = clean.groupby("Cooling_Mode")["Clock_Speed_GHz"].transform("mean")
    clean["Clock_Speed_GHz"] = clean["Clock_Speed_GHz"].fillna(group_means).fillna(mode_means)
    clean.drop(columns=["_util_bucket"], inplace=True)

    # Order columns cleanly
    ordered_cols = [
        "Timestamp",
        "Case_ID",
        "Cooling_Mode",
        "Cooling_Mode_Label",
        "Server_ID",
        "CPU_Socket",
        "Inlet_Setpoint_C",
        "DP_Setpoint_kPa",
        "Vapor_Setpoint_C",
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
        "HRU_Vapor_Temp_C",
        "Temperature",
    ]
    clean = clean[ordered_cols].sort_values(["Case_ID", "Timestamp", "Server_ID", "CPU_Socket"]).reset_index(drop=True)

    # Round floats sensibly for compact, readable CSV
    round_map = {
        "CPU_Utilization": 2,
        "CPU_Power_W": 1,
        "Clock_Speed_GHz": 4,
        "Ambient_Temperature_C": 2,
        "Diff_Pressure_Pa": 2,
        "Airflow_m3_h": 1,
        "Relative_Humidity_pct": 2,
        "Server_Inlet_Temp_C": 1,
        "Server_Outlet_Temp_C": 1,
        "DIMM_Temp_C": 2,
        "PCH_Temp_C": 1,
        "Fan_Speed_rpm": 1,
        "HRU_Cooling_Power_W": 1,
        "HRU_Vapor_Temp_C": 2,
        "Temperature": 1,
    }
    for col, digits in round_map.items():
        clean[col] = clean[col].round(digits)

    if save:
        clean.to_csv(OUTPUT_PATH, index=False)
        print(f"Saved unified HEATWISE OCP dataset: {OUTPUT_PATH}")
        print(f"  Rows: {len(clean):,} | Columns: {len(clean.columns)}")
        print(f"  Air rows: {(clean['Cooling_Mode'] == 0).sum():,} | Hybrid rows: {(clean['Cooling_Mode'] == 1).sum():,}")
        print(f"  Cases: {sorted(clean['Case_ID'].unique().tolist())}")

    return clean


if __name__ == "__main__":
    build_dataset(save=True)
