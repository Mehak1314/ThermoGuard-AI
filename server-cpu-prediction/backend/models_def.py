"""
models_def.py — Shared custom scikit-learn-compatible estimators.
Keeping ModeAwareRandomForest in an importable module avoids __main__ pickle issues.
"""

import numpy as np
from sklearn.base import BaseEstimator, RegressorMixin
from sklearn.ensemble import RandomForestRegressor


class ModeAwareRandomForest(BaseEstimator, RegressorMixin):
    """
    Fits separate Random Forest regressors for Air Cooling (Cooling_Mode == 0)
    and Hybrid Two-Phase Liquid Cooling (Cooling_Mode == 1).

    This eliminates cross-mode tree bleeding (e.g., Air 45°C inlet trees
    leaking into Hybrid 45°C inlet predictions in Leave-One-Case-Out tests)
    because air cooling and boiling two-phase cooling obey distinct physics.

    Assumes column 0 of X is the scaled Cooling_Mode feature (negative = Air,
    positive = Hybrid, since it is binary 0/1 standardized by StandardScaler).
    """

    def __init__(
        self,
        n_estimators: int = 100,
        max_depth: int = 10,
        min_samples_split: int = 12,
        min_samples_leaf: int = 6,
        max_features: str = "sqrt",
        random_state: int = 42,
        n_jobs: int = -1,
    ):
        self.n_estimators = n_estimators
        self.max_depth = max_depth
        self.min_samples_split = min_samples_split
        self.min_samples_leaf = min_samples_leaf
        self.max_features = max_features
        self.random_state = random_state
        self.n_jobs = n_jobs

    def _build_rf(self):
        return RandomForestRegressor(
            n_estimators=self.n_estimators,
            max_depth=self.max_depth,
            min_samples_split=self.min_samples_split,
            min_samples_leaf=self.min_samples_leaf,
            max_features=self.max_features,
            random_state=self.random_state,
            n_jobs=self.n_jobs,
        )

    def _split_masks(self, X_arr):
        # StandardScaler maps 0 -> negative value, 1 -> positive value.
        # For raw unscaled inputs (0/1), threshold 0.5 works; detect automatically.
        col0 = X_arr[:, 0]
        if col0.min() < -0.01:
            air_mask = col0 < 0.0
        else:
            air_mask = col0 < 0.5
        return air_mask, ~air_mask

    def fit(self, X, y):
        X_arr = X.values if hasattr(X, "values") else np.asarray(X)
        y_arr = y.values if hasattr(y, "values") else np.asarray(y)

        air_mask, hyb_mask = self._split_masks(X_arr)
        self.air_model_ = self._build_rf()
        self.hybrid_model_ = self._build_rf()
        self.air_weight_ = float(air_mask.mean())
        self.hybrid_weight_ = float(hyb_mask.mean())

        if air_mask.any():
            self.air_model_.fit(X_arr[air_mask, 1:], y_arr[air_mask])
        if hyb_mask.any():
            self.hybrid_model_.fit(X_arr[hyb_mask, 1:], y_arr[hyb_mask])

        # Compute variance-weighted feature importance across both sub-models
        # plus Cooling_Mode share (based on between-mode target variance explained).
        total_var = float(np.var(y_arr))
        if total_var > 0 and air_mask.any() and hyb_mask.any():
            within_var = (
                self.air_weight_ * float(np.var(y_arr[air_mask]))
                + self.hybrid_weight_ * float(np.var(y_arr[hyb_mask]))
            )
            mode_share = float(np.clip((total_var - within_var) / total_var, 0.0, 1.0))
        else:
            mode_share = 0.0

        remaining = 1.0 - mode_share
        sub_imp = np.zeros(X_arr.shape[1] - 1, dtype=float)
        if air_mask.any():
            sub_imp += self.air_weight_ * self.air_model_.feature_importances_
        if hyb_mask.any():
            sub_imp += self.hybrid_weight_ * self.hybrid_model_.feature_importances_
        if sub_imp.sum() > 0:
            sub_imp = (sub_imp / sub_imp.sum()) * remaining

        self.feature_importances_ = np.concatenate([[mode_share], sub_imp])
        return self

    def predict(self, X):
        X_arr = X.values if hasattr(X, "values") else np.asarray(X)
        air_mask, hyb_mask = self._split_masks(X_arr)
        preds = np.zeros(len(X_arr), dtype=float)
        if air_mask.any():
            preds[air_mask] = self.air_model_.predict(X_arr[air_mask, 1:])
        if hyb_mask.any():
            preds[hyb_mask] = self.hybrid_model_.predict(X_arr[hyb_mask, 1:])
        return preds
