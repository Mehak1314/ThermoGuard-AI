"""
model_loader.py — Loads trained models and metadata at startup
"""

import json
import pathlib
import joblib
import pandas as pd

BASE_DIR = pathlib.Path(__file__).parent
MODELS_DIR = BASE_DIR / "models"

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

MODEL_FILE_MAP = {
    "Random Forest": "rf_model.pkl",
    "Decision Tree (Shallow)": "dt_model.pkl",
    "Linear Regression": "lr_model.pkl",
}


class ModelLoader:
    def __init__(self):
        self.models = {}
        self.scaler = None
        self.metadata = {}
        self.loaded = False

    def load(self):
        """Load models, scaler, and metadata from disk."""
        meta_path = MODELS_DIR / "metadata.json"
        if not meta_path.exists():
            raise FileNotFoundError(
                "Models not found. Run 'python train.py' first."
            )

        with open(meta_path, "r") as f:
            self.metadata = json.load(f)

        self.scaler = joblib.load(MODELS_DIR / "scaler.pkl")

        for model_name, fname in MODEL_FILE_MAP.items():
            path = MODELS_DIR / fname
            if path.exists():
                self.models[model_name] = joblib.load(path)

        self.loaded = True
        return self

    def predict(
        self,
        cooling_mode: int,
        cpu_utilization: float,
        cpu_power_w: float,
        clock_speed_ghz: float,
        ambient_temperature_c: float,
        diff_pressure_pa: float,
        airflow_m3_h: float,
        relative_humidity_pct: float,
        model_name: str = "Random Forest",
    ):
        if not self.loaded:
            raise RuntimeError("Models not loaded. Call load() first.")

        if model_name not in self.models:
            raise ValueError(
                f"Model '{model_name}' not available. Choose from: {list(self.models.keys())}"
            )

        # Compute engineered features (identical to training pipeline)
        safe_airflow = max(airflow_m3_h, 1.0)
        power_airflow_ratio = (cpu_power_w / safe_airflow) * 100.0
        workload_power = cpu_utilization * cpu_power_w

        input_df = pd.DataFrame(
            [[
                cooling_mode,
                cpu_utilization,
                cpu_power_w,
                clock_speed_ghz,
                ambient_temperature_c,
                diff_pressure_pa,
                airflow_m3_h,
                relative_humidity_pct,
                power_airflow_ratio,
                workload_power,
            ]],
            columns=FEATURES,
        )

        input_scaled = self.scaler.transform(input_df)
        prediction = float(self.models[model_name].predict(input_scaled)[0])

        return prediction, power_airflow_ratio, workload_power

    def get_thermal_status(self, temperature: float):
        thresholds = self.metadata.get("thresholds", {"normal": 60.0, "warning": 80.0})
        if temperature < thresholds["normal"]:
            return "NORMAL — Well within safe Xeon operating margin.", "normal"
        elif temperature < thresholds["warning"]:
            return "WARNING — Elevated thermal load; monitor airflow & cooling.", "warning"
        else:
            return "CRITICAL — Near thermal throttling wall (~93°C observed in air cooling).", "critical"

    @property
    def available_models(self):
        return list(self.models.keys())


# Singleton instance
loader = ModelLoader()
