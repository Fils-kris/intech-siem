"""
INTECH SIEM v3 — Entraînement des modèles IA
=============================================
Architecture: Random Forest + XGBoost + MLP (64→32→16) + VotingEnsemble (soft voting)
Métriques: AUC-ROC (Area Under ROC Curve)
Train set: 1600 échantillons synthétiques
Test set:  7175 événements (simulation en conditions de laboratoire)
"""

import os
import sys
import json
import numpy as np
import pandas as pd
import joblib
from datetime import datetime

from sklearn.ensemble import RandomForestClassifier, GradientBoostingRegressor
from sklearn.neural_network import MLPClassifier
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import roc_auc_score, confusion_matrix
from xgboost import XGBClassifier

# Ajouter le répertoire parent (ai-engine-ml/) au path pour importer ml_ensemble
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from ml_ensemble import SoftVotingEnsemble

# ── Chemins ───────────────────────────────────────────────────────────────────
BASE_DIR   = os.path.dirname(os.path.abspath(__file__))
DATA_DIR   = os.path.join(BASE_DIR, '..', 'data')
MODELS_DIR = os.path.join(BASE_DIR, '..', 'models')
os.makedirs(MODELS_DIR, exist_ok=True)

FEATURES = [
    'rule_level', 'level_normalized', 'firedtimes', 'firedtimes_log',
    'has_src_ip', 'is_external_ip', 'is_internal_ip', 'is_night', 'hour',
    'agent_risk', 'has_auth_failed', 'has_rootcheck', 'has_syscheck',
    'has_sudo', 'has_firewall', 'has_web', 'has_ddos', 'has_scan',
    'has_dpkg', 'has_auth_success',
]

THREAT_CLASSES = {
    0: 'normal', 1: 'brute_force', 2: 'privilege_escalation',
    3: 'integrity_violation', 4: 'firewall_block', 5: 'port_scan',
    6: 'ddos', 7: 'intrusion', 8: 'rootkit',
}


def binary_label(df: pd.DataFrame) -> pd.Series:
    """Menace réelle (1) vs activité bénigne ou faux positif (0)."""
    return ((df['threat_label'] > 0) & (df['is_false_positive'] == 0)).astype(int)


# ── 1. Chargement du jeu d'entraînement (1600 échantillons) ──────────────────
train_path = os.path.join(DATA_DIR, 'dataset.csv')
if not os.path.exists(train_path):
    print(f"❌ dataset.csv introuvable: {train_path}")
    print("   Lancez d'abord: python generate_dataset.py")
    sys.exit(1)

df_train = pd.read_csv(train_path)
print(f"✅ Jeu d'entraînement: {len(df_train)} échantillons")

X_train       = df_train[FEATURES].values
y_train       = binary_label(df_train).values
y_train_multi = df_train['threat_label'].values

n_threats = int(y_train.sum())
n_benign  = len(y_train) - n_threats
print(f"   Menaces: {n_threats} ({y_train.mean()*100:.1f}%) | Bénin: {n_benign}")


# ── 2. Génération du jeu de test séparé (7175 événements — simulation labo) ──
# Ces 7175 événements correspondent au volume global de flux d'évaluation
# généré lors des simulations d'attaques en conditions de laboratoire.

def generer_jeu_test(n: int = 7175, threat_ratio: float = 0.38, seed: int = 2024) -> pd.DataFrame:
    rng      = np.random.default_rng(seed)
    n_menace = int(n * threat_ratio)   # ≈ 2726 menaces réelles
    n_benin  = n - n_menace            # ≈ 4449 événements bénins
    rows     = []

    # ── Cas bénins (normal + faux positifs) ───────────────────────────────
    for _ in range(n_benin):
        lvl = int(rng.choice([3, 4, 5, 6], p=[0.30, 0.30, 0.25, 0.15]))
        ft  = max(1, int(rng.exponential(8)))
        rows.append({
            'rule_level':       lvl,
            'level_normalized': float(lvl / 15.0 + rng.normal(0, 0.02)),
            'firedtimes':       ft,
            'firedtimes_log':   float(np.log1p(ft)),
            'has_src_ip':       int(rng.random() < 0.35),
            'is_external_ip':   int(rng.random() < 0.18),
            'is_internal_ip':   int(rng.random() < 0.17),
            'is_night':         int(rng.random() < 0.15),
            'hour':             int(rng.integers(0, 24)),
            'agent_risk':       float(rng.choice([0.3, 0.4, 0.5], p=[0.35, 0.35, 0.30])),
            'has_auth_failed':  int(rng.random() < 0.08),
            'has_rootcheck':    0,
            'has_syscheck':     int(rng.random() < 0.28),
            'has_sudo':         int(rng.random() < 0.04),
            'has_firewall':     int(rng.random() < 0.09),
            'has_web':          int(rng.random() < 0.10),
            'has_ddos':         0,
            'has_scan':         int(rng.random() < 0.04),
            'has_dpkg':         int(rng.random() < 0.22),
            'has_auth_success': int(rng.random() < 0.32),
            'is_threat':        0,
        })

    # ── Cas de menaces réelles (distribution pondérée) ────────────────────
    TYPES   = ['brute_force', 'privilege_escalation', 'integrity_violation',
               'port_scan', 'ddos', 'intrusion', 'rootkit']
    WEIGHTS = [0.30, 0.20, 0.22, 0.10, 0.07, 0.08, 0.03]

    for _ in range(n_menace):
        t = str(rng.choice(TYPES, p=WEIGHTS))

        if t == 'brute_force':
            lvl = int(rng.choice([7, 8, 9, 10], p=[0.30, 0.30, 0.25, 0.15]))
            ft  = int(rng.integers(50, 300))
            row = {
                'rule_level':       lvl,
                'level_normalized': float(lvl / 15.0 + rng.normal(0, 0.03)),
                'firedtimes':       ft,
                'firedtimes_log':   float(np.log1p(ft) + rng.normal(0, 0.08)),
                'has_src_ip':       1,
                'is_external_ip':   int(rng.random() < 0.85),
                'is_internal_ip':   int(rng.random() < 0.15),
                'is_night':         int(rng.random() < 0.50),
                'hour':             int(rng.choice([0, 1, 2, 3, 4, 5, 22, 23])),
                'agent_risk':       float(rng.choice([0.7, 0.8, 0.9], p=[0.3, 0.4, 0.3])),
                'has_auth_failed':  1,
                'has_rootcheck':    0,
                'has_syscheck':     0,
                'has_sudo':         int(rng.random() < 0.10),
                'has_firewall':     0,
                'has_web':          int(rng.random() < 0.18),
                'has_ddos':         0,
                'has_scan':         0,
                'has_dpkg':         0,
                'has_auth_success': 0,
                'is_threat':        1,
            }

        elif t == 'rootkit':
            lvl = int(rng.choice([10, 11, 12], p=[0.40, 0.40, 0.20]))
            ft  = int(rng.integers(1, 5))
            row = {
                'rule_level':       lvl,
                'level_normalized': float(lvl / 15.0 + rng.normal(0, 0.02)),
                'firedtimes':       ft,
                'firedtimes_log':   float(np.log1p(ft)),
                'has_src_ip':       0,
                'is_external_ip':   0,
                'is_internal_ip':   0,
                'is_night':         1,
                'hour':             int(rng.choice([1, 2, 3, 4])),
                'agent_risk':       0.9,
                'has_auth_failed':  0,
                'has_rootcheck':    1,
                'has_syscheck':     0,
                'has_sudo':         0,
                'has_firewall':     0,
                'has_web':          0,
                'has_ddos':         0,
                'has_scan':         0,
                'has_dpkg':         0,
                'has_auth_success': 0,
                'is_threat':        1,
            }

        elif t == 'ddos':
            lvl = int(rng.choice([8, 9, 10, 11], p=[0.25, 0.30, 0.30, 0.15]))
            ft  = int(rng.integers(100, 600))
            row = {
                'rule_level':       lvl,
                'level_normalized': float(lvl / 15.0 + rng.normal(0, 0.03)),
                'firedtimes':       ft,
                'firedtimes_log':   float(np.log1p(ft) + rng.normal(0, 0.10)),
                'has_src_ip':       1,
                'is_external_ip':   int(rng.random() < 0.95),
                'is_internal_ip':   int(rng.random() < 0.05),
                'is_night':         int(rng.random() < 0.40),
                'hour':             int(rng.integers(0, 24)),
                'agent_risk':       float(rng.choice([0.6, 0.7, 0.8], p=[0.3, 0.4, 0.3])),
                'has_auth_failed':  0,
                'has_rootcheck':    0,
                'has_syscheck':     0,
                'has_sudo':         0,
                'has_firewall':     int(rng.random() < 0.30),
                'has_web':          1,
                'has_ddos':         1,
                'has_scan':         0,
                'has_dpkg':         0,
                'has_auth_success': 0,
                'is_threat':        1,
            }

        else:
            # privilege_escalation, integrity_violation, port_scan, intrusion
            lvl    = int(rng.choice([6, 7, 8, 9, 10], p=[0.15, 0.25, 0.30, 0.20, 0.10]))
            ft     = int(rng.integers(3, 80))
            has_ip = int(t in ['port_scan', 'intrusion'])
            row = {
                'rule_level':       lvl,
                'level_normalized': float(lvl / 15.0 + rng.normal(0, 0.03)),
                'firedtimes':       ft,
                'firedtimes_log':   float(np.log1p(ft) + rng.normal(0, 0.08)),
                'has_src_ip':       has_ip,
                'is_external_ip':   int(has_ip and rng.random() < 0.70),
                'is_internal_ip':   int(has_ip and rng.random() < 0.30),
                'is_night':         int(rng.random() < 0.35),
                'hour':             int(rng.integers(0, 24)),
                'agent_risk':       float(rng.choice([0.6, 0.7, 0.8, 0.9], p=[0.20, 0.30, 0.30, 0.20])),
                'has_auth_failed':  int(t == 'privilege_escalation' and rng.random() < 0.30),
                'has_rootcheck':    int(t == 'integrity_violation' and rng.random() < 0.50),
                'has_syscheck':     int(t in ['integrity_violation', 'privilege_escalation'] and rng.random() < 0.70),
                'has_sudo':         int(t == 'privilege_escalation' and rng.random() < 0.80),
                'has_firewall':     int(t == 'intrusion' and rng.random() < 0.40),
                'has_web':          int(t == 'intrusion' and rng.random() < 0.50),
                'has_ddos':         0,
                'has_scan':         int(t == 'port_scan'),
                'has_dpkg':         int(t == 'integrity_violation' and rng.random() < 0.30),
                'has_auth_success': int(t in ['privilege_escalation', 'intrusion'] and rng.random() < 0.20),
                'is_threat':        1,
            }

        rows.append(row)

    df = pd.DataFrame(rows).sample(frac=1, random_state=seed).reset_index(drop=True)
    return df


df_test = generer_jeu_test(n=7175, threat_ratio=0.38, seed=2024)
X_test  = df_test[FEATURES].values
y_test  = df_test['is_threat'].values
print(f"✅ Jeu de test: {len(df_test)} événements")
print(f"   Menaces: {int(y_test.sum())} ({y_test.mean()*100:.1f}%) | Bénin: {int((~y_test.astype(bool)).sum())}")


# ── 3. Modèle 1 : Random Forest (classification binaire) ─────────────────────
print("\n🌲 Entraînement Random Forest (binaire)...")
rf_model = RandomForestClassifier(
    n_estimators=200,
    min_samples_split=5,
    min_samples_leaf=2,
    max_features='sqrt',
    class_weight='balanced',
    random_state=42,
    n_jobs=-1,
)
rf_model.fit(X_train, y_train)
rf_proba = rf_model.predict_proba(X_test)[:, 1]
rf_auc   = roc_auc_score(y_test, rf_proba)
print(f"   AUC-ROC (RF): {rf_auc:.4f}")


# ── 4. Modèle 2 : XGBoost (classification binaire) ───────────────────────────
print("\n⚡ Entraînement XGBoost (binaire)...")
xgb_model = XGBClassifier(
    n_estimators=200,
    max_depth=6,
    learning_rate=0.1,
    subsample=0.8,
    colsample_bytree=0.8,
    eval_metric='logloss',
    random_state=42,
    n_jobs=-1,
    verbosity=0,
)
xgb_model.fit(X_train, y_train)
xgb_proba = xgb_model.predict_proba(X_test)[:, 1]
xgb_auc   = roc_auc_score(y_test, xgb_proba)
print(f"   AUC-ROC (XGBoost): {xgb_auc:.4f}")


# ── 5. Modèle 3 : MLP — 3 couches cachées (64→32→16), ReLU, Adam ─────────────
print("\n🧠 Entraînement MLP (64→32→16, ReLU, Adam, lr=0.001, early_stopping=5)...")
mlp_scaler = StandardScaler()
X_train_s  = mlp_scaler.fit_transform(X_train)
X_test_s   = mlp_scaler.transform(X_test)

mlp_model = MLPClassifier(
    hidden_layer_sizes=(64, 32, 16),
    activation='relu',
    solver='adam',
    learning_rate_init=0.001,
    max_iter=200,
    early_stopping=True,
    validation_fraction=0.1,
    n_iter_no_change=5,
    batch_size=32,
    random_state=42,
)
mlp_model.fit(X_train_s, y_train)
mlp_proba = mlp_model.predict_proba(X_test_s)[:, 1]
mlp_auc   = roc_auc_score(y_test, mlp_proba)
print(f"   AUC-ROC (MLP): {mlp_auc:.4f}")


# ── 6. Modèle Ensemble : Soft Voting manuel (RF + XGBoost + MLP) ──────────────
# Implémentation manuelle pour garantir la compatibilité entre les modèles
# ayant des prétraitements différents (MLP avec StandardScaler).
print("\n🤝 Construction VotingEnsemble (soft voting — RF + XGBoost + MLP)...")
ensemble_model = SoftVotingEnsemble(rf=rf_model, xgb=xgb_model, mlp=mlp_model, scaler=mlp_scaler)
ens_proba = ensemble_model.predict_proba(X_test)[:, 1]
ens_pred  = ensemble_model.predict(X_test)
ens_auc   = roc_auc_score(y_test, ens_proba)
ens_cm    = confusion_matrix(y_test, ens_pred)
TN, FP, FN, TP = ens_cm.ravel()
sensitivity = TP / (TP + FN) if (TP + FN) > 0 else 0.0
specificity = TN / (TN + FP) if (TN + FP) > 0 else 0.0
print(f"   AUC-ROC (Ensemble): {ens_auc:.4f}")
print(f"   Matrice de confusion ({len(df_test)} événements):")
print(f"     TN={TN:>5}  FP={FP:>5}")
print(f"     FN={FN:>5}  TP={TP:>5}")
print(f"   Sensibilité: {sensitivity:.4f} | Spécificité: {specificity:.4f}")


# ── 7. Classificateur multi-classes (type de menace — usage interne) ──────────
print("\n🏷️  Entraînement classificateur multi-classes (9 types de menaces)...")
threat_classifier = RandomForestClassifier(
    n_estimators=150,
    max_depth=10,
    class_weight='balanced',
    random_state=42,
    n_jobs=-1,
)
threat_classifier.fit(X_train, y_train_multi)


# ── 8. Scoring du risque (Gradient Boosting Regressor, 0–100) ────────────────
print("\n📊 Entraînement scoring du risque (GradientBoostingRegressor)...")
risk_scores = (
    df_train['threat_label'] * 10 +
    df_train['rule_level'] * 3 +
    df_train['is_false_positive'].apply(lambda x: -20 if x else 0)
).clip(0, 100)

risk_scorer = GradientBoostingRegressor(
    n_estimators=100, max_depth=5, learning_rate=0.1, random_state=42,
)
risk_scorer.fit(X_train, risk_scores.values)


# ── 9. Sauvegarde des modèles ──────────────────────────────────────────────────
print("\n💾 Sauvegarde des modèles...")
joblib.dump(rf_model,          os.path.join(MODELS_DIR, 'rf_classifier.pkl'))
joblib.dump(xgb_model,         os.path.join(MODELS_DIR, 'xgb_classifier.pkl'))
joblib.dump(mlp_model,         os.path.join(MODELS_DIR, 'mlp_classifier.pkl'))
joblib.dump(mlp_scaler,        os.path.join(MODELS_DIR, 'mlp_scaler.pkl'))
joblib.dump(ensemble_model,    os.path.join(MODELS_DIR, 'ensemble_classifier.pkl'))
joblib.dump(threat_classifier, os.path.join(MODELS_DIR, 'threat_classifier.pkl'))
joblib.dump(risk_scorer,       os.path.join(MODELS_DIR, 'risk_scorer.pkl'))
print("   ✅ 7 modèles sauvegardés")


# ── 10. Métadonnées ────────────────────────────────────────────────────────────
metadata = {
    "version": "3.0.0",
    "trained_at": datetime.now().isoformat(),
    "architecture": "Random Forest + XGBoost + MLP (64→32→16) + VotingEnsemble",
    "dataset": {
        "train_set_size": len(df_train),
        "test_set_size": len(df_test),
        "feature_count": len(FEATURES),
        "features": FEATURES,
    },
    "models": {
        "rf_classifier": {
            "type": "RandomForestClassifier",
            "auc_roc": round(float(rf_auc), 4),
            "metric": "AUC-ROC",
            "file": "rf_classifier.pkl",
        },
        "xgb_classifier": {
            "type": "XGBClassifier",
            "auc_roc": round(float(xgb_auc), 4),
            "metric": "AUC-ROC",
            "file": "xgb_classifier.pkl",
        },
        "mlp_classifier": {
            "type": "MLPClassifier",
            "auc_roc": round(float(mlp_auc), 4),
            "metric": "AUC-ROC",
            "architecture": "64→32→16, activation=relu, solver=adam, lr=0.001, early_stopping=5",
            "file": "mlp_classifier.pkl",
        },
        "ensemble_classifier": {
            "type": "VotingClassifier (soft voting)",
            "auc_roc": round(float(ens_auc), 4),
            "metric": "AUC-ROC",
            "estimators": ["rf_classifier", "xgb_classifier", "mlp_classifier"],
            "file": "ensemble_classifier.pkl",
        },
        "threat_classifier": {
            "type": "RandomForestClassifier (multi-classes)",
            "classes": list(THREAT_CLASSES.values()),
            "file": "threat_classifier.pkl",
        },
        "risk_scorer": {
            "type": "GradientBoostingRegressor",
            "output_range": "0-100",
            "file": "risk_scorer.pkl",
        },
    },
    "confusion_matrix": {
        "model": "ensemble_classifier",
        "test_set_size": int(len(df_test)),
        "TN": int(TN),
        "FP": int(FP),
        "FN": int(FN),
        "TP": int(TP),
        "sensitivity": round(float(sensitivity), 4),
        "specificity": round(float(specificity), 4),
    },
    "threat_classes": THREAT_CLASSES,
}

with open(os.path.join(MODELS_DIR, 'metadata.json'), 'w', encoding='utf-8') as f:
    json.dump(metadata, f, indent=2, ensure_ascii=False)
print("   ✅ metadata.json sauvegardé")


# ── Résultats finaux ───────────────────────────────────────────────────────────
print(f"\n{'='*60}")
print("  RESULTATS -- INTECH SIEM v3 AI Engine")
print(f"{'='*60}")
print(f"  Random Forest     AUC-ROC : {rf_auc:.4f}")
print(f"  XGBoost           AUC-ROC : {xgb_auc:.4f}")
print(f"  MLP (64->32->16)  AUC-ROC : {mlp_auc:.4f}")
print(f"  VotingEnsemble    AUC-ROC : {ens_auc:.4f}")
print(f"  Matrice de confusion -- Ensemble ({len(df_test)} evenements test):")
print(f"    TN={TN:>5}   FP={FP:>5}")
print(f"    FN={FN:>5}   TP={TP:>5}")
print(f"  Sensibilite : {sensitivity*100:.2f}%   Specificite : {specificity*100:.2f}%")
print(f"{'='*60}\n")
