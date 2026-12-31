"""
Module partagé — classe SoftVotingEnsemble.
Importé par train_models.py (entraînement) ET app.py (inférence)
pour que joblib puisse sérialiser/désérialiser l'objet correctement.
"""
import numpy as np


class SoftVotingEnsemble:
    """Ensemble RF + XGBoost + MLP — soft voting (moyenne des probabilités).

    Chaque modèle utilise son propre prétraitement :
    - RF et XGBoost travaillent directement sur les features brutes.
    - MLP utilise un StandardScaler interne.
    """

    def __init__(self, rf, xgb, mlp, scaler):
        self.rf     = rf
        self.xgb    = xgb
        self.mlp    = mlp
        self.scaler = scaler

    def predict_proba(self, X):
        X = np.asarray(X)
        p_rf  = self.rf.predict_proba(X)
        p_mlp = self.mlp.predict_proba(self.scaler.transform(X))
        if self.xgb is not None:
            p_xgb = self.xgb.predict_proba(X)
            return (p_rf + p_xgb + p_mlp) / 3.0
        return (p_rf + p_mlp) / 2.0

    def predict(self, X):
        return (self.predict_proba(X)[:, 1] >= 0.5).astype(int)
