from pydantic import BaseModel, Field, ConfigDict
from typing import Optional


class PredictionRequest(BaseModel):
    model_config = ConfigDict(protected_namespaces=())
    cooling_mode: int = Field(
        default=0,
        ge=0,
        le=1,
        description="Cooling Mode: 0 = Air Cooling, 1 = Hybrid Two-Phase Direct-to-Chip Liquid Cooling",
    )
    cpu_utilization: float = Field(..., ge=0.0, le=125.0, description="CPU Utilization (%)")
    cpu_power_w: float = Field(..., ge=5.0, le=160.0, description="Per-CPU Power Draw (W)")
    clock_speed_ghz: float = Field(..., ge=1.0, le=3.5, description="Mean CPU Clock Speed (GHz)")
    ambient_temperature_c: float = Field(..., ge=15.0, le=50.0, description="Tunnel Inlet Air Temperature (°C)")
    diff_pressure_pa: float = Field(..., ge=1.5, le=11.0, description="Wind-Tunnel Differential Pressure (Pa)")
    airflow_m3_h: float = Field(..., ge=150.0, le=400.0, description="Wind-Tunnel Airflow (m³/h)")
    relative_humidity_pct: float = Field(..., ge=5.0, le=45.0, description="Tunnel Relative Humidity (%)")
    model_name: Optional[str] = Field(default="Random Forest", description="Model to use for prediction")


class PredictionResponse(BaseModel):
    model_config = ConfigDict(protected_namespaces=())
    predicted_temperature: float
    alternate_cooling_temperature: float
    cooling_mode_used: str
    alternate_cooling_mode: str
    temperature_delta_vs_alternate: float
    model_used: str
    thermal_status: str
    thermal_level: str  # "normal" | "warning" | "critical"
    power_airflow_ratio: float
    workload_power: float
    disclaimer: str


class ModelMetrics(BaseModel):
    name: str
    r2: float
    rmse: float
    mse: float
    mape: float
    cv_r2_mean: float
    cv_r2_std: float
    train_r2: float
    test_r2: float


class DatasetStats(BaseModel):
    total_records: int
    air_records: int
    hybrid_records: int
    avg_temperature: float
    max_temperature: float
    min_temperature: float
    avg_cpu_utilization: float
    avg_cpu_power_w: float
    missing_values: int
    features_count: int
