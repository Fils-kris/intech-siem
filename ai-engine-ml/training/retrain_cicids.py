"""
Re-entrainement INTECH SIEM v3 avec donnees reelles CICIDS-2017
Usage : python training/retrain_cicids.py
"""
import os, sys, warnings, json, time
import numpy as np
import pandas as pd
import joblib
from datetime import datetime

# Rendre ml_ensemble importable depuis le dossier parent (ai-engine-ml/)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from ml_ensemble import SoftVotingEnsemble

warnings.filterwarnings('ignore')

# ── Chemins ──────────────────────────────────────────────────────────
ROOT      = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR  = os.path.join(ROOT, '..', 'archive')
MODEL_DIR = os.path.join(ROOT, 'models')
os.makedirs(MODEL_DIR, exist_ok=True)

CICIDS_FILES = ['monday.csv','tuesday.csv','wednesday.csv','thursday.csv','friday.csv']
SAMPLES_PER_FILE = 40_000

# ── Mapping labels CICIDS → types menaces INTECH ─────────────────────
LABEL_TO_THREAT = {
    'BENIGN':                     'normal',
    'FTP-Patator':                'brute_force',
    'FTP-Patator - Attempted':    'brute_force',
    'SSH-Patator':                'brute_force',
    'SSH-Patator - Attempted':    'brute_force',
    'DoS Hulk':                   'ddos',
    'DoS GoldenEye':              'ddos',
    'DoS Slowloris':              'ddos',
    'DoS Slowhttptest':           'ddos',
    'DDoS':                       'ddos',
    'Heartbleed':                 'intrusion',
    'Web Attack - Brute Force':   'brute_force',
    'Web Attack - XSS':           'intrusion',
    'Web Attack - Sql Injection': 'intrusion',
    'Infiltration':               'intrusion',
    'Bot':                        'intrusion',
    'PortScan':                   'port_scan',
}
THREAT_CLASSES = ['normal','brute_force','port_scan','ddos','intrusion',
                  'firewall_block','privilege_escalation','integrity_violation','rootkit']

def label_to_class(label):
    clean  = str(label).strip().replace('–','-').replace('—','-')
    threat = LABEL_TO_THREAT.get(clean, 'intrusion')
    idx    = THREAT_CLASSES.index(threat) if threat in THREAT_CLASSES else 4
    return threat, idx

# ── IPs privees ───────────────────────────────────────────────────────
def is_private(ip_dec):
    try:
        ip = int(ip_dec)
        if (ip >> 24) == 10:                return True   # 10.x.x.x
        if (ip >> 16) == (192*256+168):     return True   # 192.168.x.x
        if (ip >> 20) == (172*256+1):       return True   # 172.16-31.x.x
        return False
    except Exception:
        return False

# ── Extraction features depuis le flux reseau (sans utiliser le label) ─
FEATURE_NAMES = [
    'rule_level','level_normalized','firedtimes','firedtimes_log',
    'has_src_ip','is_external_ip','is_internal_ip','is_night','hour','agent_risk',
    'has_auth_failed','has_rootcheck','has_syscheck','has_sudo','has_firewall',
    'has_web','has_ddos','has_scan','has_dpkg','has_auth_success',
]

def extract_features(row):
    """Derive les 20 features INTECH depuis les colonnes reseau CICIDS."""
    def safe_float(key, default=0.0):
        try: return float(row.get(key, default))
        except Exception: return default
    def safe_int(key, default=0):
        try: return int(float(row.get(key, default)))
        except Exception: return default

    pkt_rate  = safe_float('Flow Packets/s')
    flow_dur  = safe_float('Flow Duration')
    fwd_pkts  = safe_int('Total Fwd Packet')
    bwd_pkts  = safe_int('Total Bwd packets')
    syn_flags = safe_int('SYN Flag Count')
    rst_flags = safe_int('RST Flag Count')
    dst_port  = safe_int('Dst Port')
    byte_rate = safe_float('Flow Bytes/s')

    # rule_level heuristique depuis caracteristiques reseau (0-15)
    rl = 1
    if pkt_rate > 50000:                                      rl = max(rl, 12)  # DDoS intense
    elif pkt_rate > 10000:                                    rl = max(rl, 9)   # volumetrie haute
    if syn_flags > 10:                                        rl = max(rl, 8)   # SYN flood
    if rst_flags > 5:                                         rl = max(rl, 7)   # scan RST
    if dst_port in [22, 21] and fwd_pkts > 80:               rl = max(rl, 9)   # brute force SSH/FTP
    if flow_dur < 2_000_000 and fwd_pkts > 30 and bwd_pkts == 0: rl = max(rl, 7)  # scan

    # has_auth_failed : SSH/FTP avec beaucoup de tentatives et peu de reponses
    ratio_bwd = bwd_pkts / (fwd_pkts + 1)
    has_auth_failed = 1 if (dst_port in [22, 21] and fwd_pkts > 60 and ratio_bwd < 0.1) else 0

    # has_ddos : debit paquet tres eleve
    has_ddos_f = 1 if pkt_rate > 8000 or byte_rate > 5_000_000 else 0

    # has_scan : flux court, peu de paquets, pas de reponse
    has_scan_f = 1 if (flow_dur < 3_000_000 and fwd_pkts <= 5 and bwd_pkts == 0) else 0

    # has_web : port HTTP/HTTPS
    has_web_f = 1 if dst_port in [80, 443, 8080, 8443, 8000] else 0

    # has_firewall : RST present
    has_fw = 1 if rst_flags > 0 else 0

    # has_auth_success : SSH bidirectionnel petit nombre de paquets
    has_auth_succ = 1 if (dst_port == 22 and 2 <= fwd_pkts <= 40 and bwd_pkts >= 2) else 0

    # has_sudo : SSH avec privilege (heuristique : beaucoup de donnees echangees)
    fwd_bytes = safe_float('Total Length of Fwd Packet')
    has_sudo_f = 1 if (dst_port == 22 and fwd_bytes > 5000 and rl >= 7) else 0

    # IP source interne/externe
    try:
        priv = is_private(int(float(row.get('Src IP dec', 0))))
    except Exception:
        priv = True
    is_ext = 0 if priv else 1
    is_int = 1 if priv else 0

    # Heure depuis Timestamp
    ts = str(row.get('Timestamp', '12:00.0'))
    try:
        parts = ts.replace('.', ':').split(':')
        hour  = int(parts[0]) % 24
    except Exception:
        hour = 12
    is_night = 1 if (hour >= 22 or hour < 6) else 0

    # firedtimes = total paquets (proxy occurrences Wazuh)
    fired = min(max(fwd_pkts + bwd_pkts, 1), 9999)

    return [
        rl,                  # 1  rule_level
        rl / 15.0,           # 2  level_normalized
        fired,               # 3  firedtimes
        np.log1p(fired),     # 4  firedtimes_log
        1,                   # 5  has_src_ip
        is_ext,              # 6  is_external_ip
        is_int,              # 7  is_internal_ip
        is_night,            # 8  is_night
        hour,                # 9  hour
        rl / 15.0,           # 10 agent_risk
        has_auth_failed,     # 11 has_auth_failed
        0,                   # 12 has_rootcheck
        0,                   # 13 has_syscheck
        has_sudo_f,          # 14 has_sudo
        has_fw,              # 15 has_firewall
        has_web_f,           # 16 has_web
        has_ddos_f,          # 17 has_ddos
        has_scan_f,          # 18 has_scan
        0,                   # 19 has_dpkg
        has_auth_succ,       # 20 has_auth_success
    ]

# ── Chargement des donnees ─────────────────────────────────────────────
def load_cicids():
    all_X, all_y_bin, all_y_thr, all_y_risk = [], [], [], []
    total = 0

    for fname in CICIDS_FILES:
        fpath = os.path.join(DATA_DIR, fname)
        if not os.path.exists(fpath):
            print(f'  [!] {fname} introuvable — ignore')
            continue

        print(f'  [>] Chargement {fname}...', end='', flush=True)
        try:
            df = pd.read_csv(fpath, low_memory=False, on_bad_lines='skip')
            df.columns = df.columns.str.strip()
            n  = min(SAMPLES_PER_FILE, len(df))
            df = df.sample(n=n, random_state=42)

            rows_ok = 0
            for _, row in df.iterrows():
                label = str(row.get('Label', 'BENIGN')).strip()
                if label == 'Label':
                    continue
                threat_name, threat_idx = label_to_class(label)
                feats = extract_features(row)

                all_X.append(feats)
                all_y_bin.append(0 if threat_name == 'normal' else 1)
                all_y_thr.append(threat_idx)

                rl    = feats[0]
                base  = 8 if threat_name == 'normal' else 52
                noise = np.random.uniform(-8, 8)
                all_y_risk.append(min(max(base + rl * 4 + noise, 0), 100))
                rows_ok += 1

            print(f' {rows_ok:,} lignes OK')
            total += rows_ok
        except Exception as e:
            print(f' [X] Erreur : {e}')

    print(f'\n  Total charge : {total:,} echantillons reels\n')
    return (np.array(all_X, dtype=np.float32),
            np.array(all_y_bin, dtype=np.int32),
            np.array(all_y_thr, dtype=np.int32),
            np.array(all_y_risk, dtype=np.float32))

# ── Entrainement ──────────────────────────────────────────────────────
def train_models(X, y_bin, y_thr, y_risk):
    from sklearn.ensemble import RandomForestClassifier, GradientBoostingRegressor
    from sklearn.neural_network import MLPClassifier
    from sklearn.preprocessing import StandardScaler
    from sklearn.model_selection import train_test_split
    from sklearn.metrics import roc_auc_score, confusion_matrix

    try:
        from xgboost import XGBClassifier
        USE_XGB = True
    except ImportError:
        USE_XGB = False
        print('  [!] XGBoost non installe — ignore')

    print('=' * 60)
    print('PHASE 2 — ENTRAINEMENT DES MODELES')
    print('=' * 60)

    X_tr, X_te, yb_tr, yb_te, yt_tr, yt_te, yr_tr, yr_te = train_test_split(
        X, y_bin, y_thr, y_risk, test_size=0.2, random_state=42, stratify=y_bin
    )
    print(f'  Train : {len(X_tr):,}   Test : {len(X_te):,}\n')

    # 1. Random Forest
    print('  [1/6] Random Forest Classifier...')
    rf = RandomForestClassifier(
        n_estimators=200, min_samples_split=5, min_samples_leaf=2,
        max_features='sqrt', class_weight='balanced', random_state=42, n_jobs=-1
    )
    rf.fit(X_tr, yb_tr)
    auc_rf = roc_auc_score(yb_te, rf.predict_proba(X_te)[:, 1])
    print(f'     AUC-ROC : {auc_rf:.4f}')
    joblib.dump(rf, os.path.join(MODEL_DIR, 'rf_classifier.pkl'))

    # 2. XGBoost
    xgb_model = None
    auc_xgb   = 0.0
    if USE_XGB:
        print('  [2/6] XGBoost Classifier...')
        xgb_model = XGBClassifier(
            n_estimators=200, max_depth=6, learning_rate=0.1,
            subsample=0.8, colsample_bytree=0.8,
            eval_metric='logloss', random_state=42, n_jobs=-1, verbosity=0
        )
        xgb_model.fit(X_tr, yb_tr)
        auc_xgb = roc_auc_score(yb_te, xgb_model.predict_proba(X_te)[:, 1])
        print(f'     AUC-ROC : {auc_xgb:.4f}')
        joblib.dump(xgb_model, os.path.join(MODEL_DIR, 'xgb_classifier.pkl'))
    else:
        print('  [2/6] XGBoost : ignore')

    # 3. MLP
    print('  [3/6] MLP Classifier (64->32->16)...')
    scaler = StandardScaler()
    X_tr_s = scaler.fit_transform(X_tr)
    X_te_s = scaler.transform(X_te)
    mlp = MLPClassifier(
        hidden_layer_sizes=(64, 32, 16), activation='relu', solver='adam',
        learning_rate_init=0.001, max_iter=300, early_stopping=True,
        validation_fraction=0.1, n_iter_no_change=10, batch_size=64, random_state=42
    )
    mlp.fit(X_tr_s, yb_tr)
    auc_mlp = roc_auc_score(yb_te, mlp.predict_proba(X_te_s)[:, 1])
    print(f'     AUC-ROC : {auc_mlp:.4f}')
    joblib.dump(mlp,    os.path.join(MODEL_DIR, 'mlp_classifier.pkl'))
    joblib.dump(scaler, os.path.join(MODEL_DIR, 'mlp_scaler.pkl'))

    # 4. Ensemble
    print('  [4/6] Ensemble Soft Voting...')
    ens       = SoftVotingEnsemble(rf, xgb_model, mlp, scaler)
    ens_prob  = ens.predict_proba(X_te)[:, 1]
    ens_pred  = ens.predict(X_te)
    auc_ens   = roc_auc_score(yb_te, ens_prob)
    cm        = confusion_matrix(yb_te, ens_pred)
    print(f'     AUC-ROC : {auc_ens:.4f}')
    joblib.dump(ens, os.path.join(MODEL_DIR, 'ensemble_classifier.pkl'))

    tn, fp, fn, tp = cm.ravel() if cm.shape == (2, 2) else (0, 0, 0, 0)
    sens = tp / (tp + fn) if (tp + fn) > 0 else 0
    spec = tn / (tn + fp) if (tn + fp) > 0 else 0
    fpr  = fp / (fp + tn) if (fp + tn) > 0 else 0
    print(f'     Sensibilite : {sens:.4f}  |  Specificite : {spec:.4f}  |  FPR : {fpr:.4f}')

    # 5. Multi-classes (type de menace)
    print('  [5/6] Random Forest multi-classes (9 types)...')
    rf_thr = RandomForestClassifier(
        n_estimators=150, max_depth=10, class_weight='balanced',
        random_state=42, n_jobs=-1
    )
    rf_thr.fit(X_tr, yt_tr)
    acc_thr = rf_thr.score(X_te, yt_te)
    print(f'     Accuracy : {acc_thr:.4f}')
    joblib.dump(rf_thr, os.path.join(MODEL_DIR, 'threat_classifier.pkl'))

    # 6. Risk scorer
    print('  [6/6] Gradient Boosting Risk Scorer...')
    gb = GradientBoostingRegressor(
        n_estimators=100, max_depth=5, learning_rate=0.1, random_state=42
    )
    gb.fit(X_tr, yr_tr)
    r2 = gb.score(X_te, yr_te)
    print(f'     R2 : {r2:.4f}')
    joblib.dump(gb, os.path.join(MODEL_DIR, 'risk_scorer.pkl'))

    return dict(rf=auc_rf, xgb=auc_xgb, mlp=auc_mlp, ens=auc_ens,
                sensitivity=sens, specificity=spec, fpr=fpr,
                tn=int(tn), fp=int(fp), fn=int(fn), tp=int(tp),
                threat_acc=acc_thr, risk_r2=r2)

# ── Sauvegarde metadonnees ────────────────────────────────────────────
def save_metadata(metrics, n_samples):
    meta = {
        'version':    '3.1.0',
        'trained_at': datetime.now().isoformat(),
        'data_source': 'CICIDS-2017 (bert van keulen / Kaggle) — donnees reelles',
        'architecture': 'RandomForest + XGBoost + MLP (64>32>16) + SoftVoting',
        'dataset': {
            'total_samples': n_samples,
            'source_files':  CICIDS_FILES,
            'feature_count': 20,
            'features':      FEATURE_NAMES,
        },
        'models': {
            'rf_classifier':       {'type': 'RandomForestClassifier',  'auc_roc': round(metrics['rf'],  4)},
            'xgb_classifier':      {'type': 'XGBClassifier',           'auc_roc': round(metrics['xgb'], 4)},
            'mlp_classifier':      {'type': 'MLPClassifier',           'auc_roc': round(metrics['mlp'], 4)},
            'ensemble_classifier': {'type': 'SoftVotingEnsemble',      'auc_roc': round(metrics['ens'], 4)},
            'threat_classifier':   {'type': 'RF multi-classes',        'accuracy': round(metrics['threat_acc'], 4)},
            'risk_scorer':         {'type': 'GradientBoostingRegressor','r2': round(metrics['risk_r2'], 4)},
        },
        'confusion_matrix': {
            'TN': metrics['tn'], 'FP': metrics['fp'],
            'FN': metrics['fn'], 'TP': metrics['tp'],
            'sensitivity':        round(metrics['sensitivity'], 4),
            'specificity':        round(metrics['specificity'], 4),
            'false_positive_rate': round(metrics['fpr'],        4),
        },
    }
    out = os.path.join(MODEL_DIR, 'metadata.json')
    with open(out, 'w', encoding='utf-8') as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)
    print(f'\n  [F] metadata.json mis a jour -> {out}')

# ── Main ──────────────────────────────────────────────────────────────
if __name__ == '__main__':
    t0 = time.time()
    print('\n' + '=' * 60)
    print('  INTECH SIEM v3 - Re-entrainement CICIDS-2017')
    print('=' * 60 + '\n')

    print('PHASE 1 — CHARGEMENT DES DONNEES')
    print('=' * 60)
    X, y_bin, y_thr, y_risk = load_cicids()

    if len(X) == 0:
        print('[X] Aucune donnee chargee. Verifie le dossier archive/')
        sys.exit(1)

    metrics = train_models(X, y_bin, y_thr, y_risk)
    save_metadata(metrics, len(X))

    elapsed = time.time() - t0
    print('\n' + '=' * 60)
    print(f'  [OK] Re-entrainement termine en {elapsed:.0f}s')
    print(f'  AUC-ROC Ensemble : {metrics["ens"]:.4f}')
    print(f'  Sensibilite      : {metrics["sensitivity"]:.2%}')
    print(f'  Specificite      : {metrics["specificity"]:.2%}')
    print(f'  Faux positifs    : {metrics["fpr"]:.2%}')
    print('=' * 60)
    print('  Modeles sauvegardes dans ai-engine-ml/models/')
    print('  Relance l\'API FastAPI pour utiliser les nouveaux modeles.\n')
