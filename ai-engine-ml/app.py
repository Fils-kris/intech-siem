"""
INTECH SIEM — AI Engine v3.0 (Machine Learning)
================================================
Microservice FastAPI Python avec 4 modèles ML entraînés (architecture Ensemble):
  1. Random Forest     — Détection binaire (AUC-ROC)
  2. XGBoost           — Détection binaire (AUC-ROC)
  3. MLP (64→32→16)    — Détection binaire, ReLU, Adam (AUC-ROC)
  4. VotingEnsemble    — Combinaison soft voting (AUC-ROC)
  + RandomForestClassifier multi-classes — Type de menace (usage interne)
  + GradientBoostingRegressor            — Score de risque 0-100
"""
from fastapi import FastAPI, HTTPException, Request, Security
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import APIKeyHeader
from pydantic import BaseModel
from typing import Optional, List, Dict, Any
import secrets
import uvicorn
import numpy as np
import json
import os

# Chargement des modèles ML
import joblib

BASE_DIR   = os.path.dirname(os.path.abspath(__file__))
MODELS_DIR = os.path.join(BASE_DIR, 'models')

# Importé depuis le module partagé — nécessaire pour désérialiser ensemble_classifier.pkl
from ml_ensemble import SoftVotingEnsemble  # noqa: E402

print("🔄 Chargement des modèles ML (RF + XGBoost + MLP + Ensemble)...")
try:
    rf_model       = joblib.load(os.path.join(MODELS_DIR, 'rf_classifier.pkl'))
    xgb_model      = joblib.load(os.path.join(MODELS_DIR, 'xgb_classifier.pkl'))
    mlp_model      = joblib.load(os.path.join(MODELS_DIR, 'mlp_classifier.pkl'))
    mlp_scaler     = joblib.load(os.path.join(MODELS_DIR, 'mlp_scaler.pkl'))
    ensemble_model = joblib.load(os.path.join(MODELS_DIR, 'ensemble_classifier.pkl'))
    threat_model   = joblib.load(os.path.join(MODELS_DIR, 'threat_classifier.pkl'))
    risk_model     = joblib.load(os.path.join(MODELS_DIR, 'risk_scorer.pkl'))
    with open(os.path.join(MODELS_DIR, 'metadata.json')) as f:
        metadata = json.load(f)
    ens_auc = metadata.get('models', {}).get('ensemble_classifier', {}).get('auc_roc', 0)
    print(f"✅ Modèles chargés — Ensemble AUC-ROC: {ens_auc:.4f}")
    ML_READY = True
except Exception as e:
    print(f"⚠️  Modèles non disponibles: {e}")
    print("   Lancez: cd ai-engine-ml/training && python train_models.py")
    ML_READY = False

# ============================================================
# CONFIGURATION
# ============================================================

FEATURES = [
    'rule_level','level_normalized','firedtimes','firedtimes_log',
    'has_src_ip','is_external_ip','is_internal_ip','is_night','hour',
    'agent_risk','has_auth_failed','has_rootcheck','has_syscheck',
    'has_sudo','has_firewall','has_web','has_ddos','has_scan',
    'has_dpkg','has_auth_success',
]

THREAT_NAMES = {
    0:'normal', 1:'brute_force', 2:'privilege_escalation',
    3:'integrity_violation', 4:'firewall_block', 5:'port_scan',
    6:'ddos', 7:'intrusion', 8:'rootkit'
}

LEVELS_HUMAN = {
    0:  {"label":"Information système",   "color":"#475569","badge":"Normal",    "description":"Message informatif — aucune action requise"},
    1:  {"label":"Activité normale",      "color":"#475569","badge":"Normal",    "description":"Comportement attendu du système"},
    2:  {"label":"Activité normale",      "color":"#475569","badge":"Normal",    "description":"Comportement attendu du système"},
    3:  {"label":"À surveiller",          "color":"#64748b","badge":"Mineur",    "description":"Événement mineur — surveillance recommandée"},
    4:  {"label":"À surveiller",          "color":"#64748b","badge":"Mineur",    "description":"Événement mineur — surveillance recommandée"},
    5:  {"label":"Attention requise",     "color":"#0ea5e9","badge":"Modéré",    "description":"Événement notable qui mérite votre attention"},
    6:  {"label":"Attention requise",     "color":"#0ea5e9","badge":"Modéré",    "description":"Événement notable qui mérite votre attention"},
    7:  {"label":"Problème détecté",      "color":"#fbbf24","badge":"Attention", "description":"Anomalie détectée — vérification conseillée"},
    8:  {"label":"Problème sérieux",      "color":"#f97316","badge":"Sérieux",   "description":"Situation anormale nécessitant intervention"},
    9:  {"label":"Problème sérieux",      "color":"#f97316","badge":"Sérieux",   "description":"Situation anormale nécessitant intervention"},
    10: {"label":"Menace active",         "color":"#ef4444","badge":"Danger",    "description":"Menace identifiée — agir rapidement"},
    11: {"label":"Menace active",         "color":"#ef4444","badge":"Danger",    "description":"Menace identifiée — agir rapidement"},
    12: {"label":"Danger — Agir vite",    "color":"#dc2626","badge":"Critique",  "description":"Attaque en cours ou intrusion détectée"},
    13: {"label":"Danger — Agir vite",    "color":"#dc2626","badge":"Critique",  "description":"Attaque en cours ou intrusion détectée"},
    14: {"label":"ALERTE CRITIQUE",       "color":"#ff3b5c","badge":"Critique",  "description":"Compromission grave du système"},
    15: {"label":"ALERTE CRITIQUE",       "color":"#ff3b5c","badge":"Critique",  "description":"Compromission grave du système"},
}

AGENT_NAMES = {
    'wazuh':'le serveur Wazuh','intech-app':'le serveur applicatif',
    'intech-files':'le serveur de fichiers','admins':'le poste administrateur','vmdmz':'le serveur DMZ'
}

IP_NAMES = {
    '192.168.10.1':'Pare-feu pfSense','192.168.10.10':'Serveur de fichiers',
    '192.168.10.20':'Serveur applicatif','192.168.10.30':'Poste administrateur',
    '192.168.10.40':'Serveur Wazuh SIEM','192.168.20.10':'Zone DMZ',
    '10.8.0.1':'Passerelle VPN','10.8.0.2':'Client VPN','127.0.0.1':'Machine locale',
}

RECOMMENDATIONS = {
    'brute_force': {
        'message': 'Blocage immédiat de l\'IP source et surveillance renforcée du compte cible',
        'actions': [
            {'id':'bloquer_ip','label':'Bloquer l\'IP','icone':'🔒','description':'Ajouter à la liste noire pfSense'},
            {'id':'creer_incident','label':'Créer incident','icone':'📋','description':'Ouvrir un ticket d\'investigation'},
            {'id':'surveiller','label':'Surveiller','icone':'👁','description':'Surveillance renforcée'},
        ]
    },
    'rootkit': {
        'message': 'Isolation immédiate de la machine — compromission critique détectée',
        'actions': [
            {'id':'isoler_machine','label':'Isoler la machine','icone':'🔴','description':'Couper du réseau immédiatement'},
            {'id':'backup','label':'Backup forensique','icone':'💾','description':'Sauvegarder l\'état actuel'},
            {'id':'creer_incident','label':'Créer incident critique','icone':'📋','description':'Escalade immédiate'},
        ]
    },
    'intrusion': {
        'message': 'Tentative d\'intrusion détectée — investigation et blocage recommandés',
        'actions': [
            {'id':'bloquer_ip','label':'Bloquer l\'IP','icone':'🔒','description':'Blocage pare-feu immédiat'},
            {'id':'creer_incident','label':'Créer incident','icone':'📋','description':'Documenter l\'intrusion'},
            {'id':'surveiller','label':'Surveiller','icone':'👁','description':'Monitoring renforcé'},
        ]
    },
    'ddos': {
        'message': 'Attaque par déni de service détectée — activation des protections',
        'actions': [
            {'id':'bloquer_ip','label':'Bloquer les IPs','icone':'🔒','description':'Blacklist des sources'},
            {'id':'creer_incident','label':'Créer incident','icone':'📋','description':'Documenter l\'attaque'},
        ]
    },
    'privilege_escalation': {
        'message': 'Escalade de privilèges détectée — vérification de légitimité requise',
        'actions': [
            {'id':'surveiller','label':'Surveiller','icone':'👁','description':'Monitoring du compte'},
            {'id':'creer_incident','label':'Créer incident','icone':'📋','description':'Documenter l\'événement'},
        ]
    },
    'integrity_violation': {
        'message': 'Intégrité du système compromise — vérification et restauration recommandées',
        'actions': [
            {'id':'backup','label':'Sauvegarder','icone':'💾','description':'Backup de l\'état actuel'},
            {'id':'surveiller','label':'Surveiller','icone':'👁','description':'Monitoring des fichiers'},
        ]
    },
    'firewall_block': {
        'message': 'Connexion suspecte bloquée par le pare-feu',
        'actions': [
            {'id':'surveiller','label':'Surveiller','icone':'👁','description':'Surveiller les tentatives'},
            {'id':'ignorer','label':'Ignorer','icone':'✓','description':'Marquer comme normal'},
        ]
    },
    'port_scan': {
        'message': 'Scan de reconnaissance détecté — analyser la source',
        'actions': [
            {'id':'bloquer_ip','label':'Bloquer l\'IP','icone':'🔒','description':'Bloquer la source'},
            {'id':'surveiller','label':'Surveiller','icone':'👁','description':'Monitoring réseau'},
        ]
    },
    'normal': {
        'message': 'Activité normale — aucune action requise',
        'actions': [
            {'id':'ignorer','label':'Ignorer','icone':'✓','description':'Confirmer comme normal'},
        ]
    },
}

# ============================================================
# EXTRACTION DES FEATURES DEPUIS UNE ALERTE
# ============================================================

def extract_features(alert: dict) -> np.ndarray:
    groups = ' '.join(alert.get('rule_groups', []) or []).lower()
    rule_level = int(alert.get('rule_level', 0) or 0)
    firedtimes = int(alert.get('firedtimes', 1) or 1)
    src_ip = alert.get('src_ip', '') or ''
    agent = alert.get('agent_name', '') or ''
    
    is_external = 1 if src_ip and not src_ip.startswith(('192.168.','10.','127.','172.')) else 0
    is_internal = 1 if src_ip and src_ip.startswith(('192.168.','10.')) else 0
    
    from datetime import datetime
    try:
        # Utiliser l'horodatage de l'alerte si disponible pour éviter le biais temporel
        ts = alert.get('timestamp') or alert.get('created_at')
        if ts:
            hour = datetime.fromisoformat(str(ts).replace('Z', '+00:00')).hour
        else:
            hour = datetime.now().hour
    except Exception:
        hour = 12
    
    agent_risk_map = {'intech-files':0.9,'intech-app':0.7,'admins':0.8,'wazuh':0.3,'vmdmz':0.6}
    
    features = [
        rule_level,
        rule_level / 15.0,
        firedtimes,
        np.log1p(firedtimes),
        1 if src_ip else 0,
        is_external,
        is_internal,
        1 if (hour < 6 or hour > 22) else 0,
        hour,
        agent_risk_map.get(agent, 0.5),
        1 if 'authentication_failed' in groups else 0,
        1 if 'rootcheck' in groups else 0,
        1 if 'syscheck' in groups else 0,
        1 if 'sudo' in groups else 0,
        1 if ('firewall' in groups or 'pfsense' in groups) else 0,
        1 if 'web' in groups else 0,
        1 if ('ddos' in groups or 'flood' in groups) else 0,
        1 if ('scan' in groups or 'recon' in groups) else 0,
        1 if 'dpkg' in groups else 0,
        1 if 'authentication_success' in groups else 0,
    ]
    return np.array(features).reshape(1, -1)

def format_ip(ip: str) -> str:
    if not ip: return 'une adresse inconnue'
    name = IP_NAMES.get(ip)
    if name: return f"{name} ({ip})"
    if ip.startswith('192.168.10.'): return f"une machine interne ({ip})"
    if ip.startswith('10.8.'): return f"un client VPN ({ip})"
    return f"une adresse externe ({ip})"

def format_machine(name: str) -> str:
    return AGENT_NAMES.get(name, f'la machine "{name}"' if name else 'une machine inconnue')

RULE_TRANSLATIONS = {
    '5710': lambda a: f"🔑 Tentative de connexion avec un utilisateur inexistant sur {format_machine(a.get('agent_name',''))}",
    '5711': lambda a: f"🔑 Mauvais mot de passe SSH sur {format_machine(a.get('agent_name',''))} depuis {format_ip(a.get('src_ip',''))}",
    '5712': lambda a: f"🔑 Multiples échecs SSH sur {format_machine(a.get('agent_name',''))} — force brute possible",
    '5715': lambda a: f"✅ Connexion SSH réussie sur {format_machine(a.get('agent_name',''))} depuis {format_ip(a.get('src_ip',''))}",
    '5501': lambda a: f"🔓 Session ouverte sur {format_machine(a.get('agent_name',''))}",
    '5502': lambda a: f"🔒 Session fermée sur {format_machine(a.get('agent_name',''))}",
    '5402': lambda a: f"⬆️ Droits administrateur utilisés sur {format_machine(a.get('agent_name',''))}",
    '5403': lambda a: f"🚨 Tentative non autorisée d'obtenir les droits admin sur {format_machine(a.get('agent_name',''))}",
    '550':  lambda a: f"⚠️ Fichier système modifié sur {format_machine(a.get('agent_name',''))}",
    '553':  lambda a: f"🗑️ Fichier système supprimé sur {format_machine(a.get('agent_name',''))}",
    '554':  lambda a: f"📄 Nouveau fichier détecté sur {format_machine(a.get('agent_name',''))}",
    '510':  lambda a: f"💀 Programme malveillant (rootkit) détecté sur {format_machine(a.get('agent_name',''))} — Action immédiate requise",
    '591':  lambda a: f"📋 Journaux archivés automatiquement sur {format_machine(a.get('agent_name',''))}",
    '2902': lambda a: f"📦 Nouveau logiciel installé sur {format_machine(a.get('agent_name',''))}",
    '2930': lambda a: f"📦 Logiciel mis à jour sur {format_machine(a.get('agent_name',''))}",
    '100002': lambda a: f"🔥 Connexion bloquée par le pare-feu depuis {format_ip(a.get('src_ip',''))}",
}

def translate_alert(alert: dict) -> str:
    rule_id = str(alert.get('rule_id', ''))
    fn = RULE_TRANSLATIONS.get(rule_id)
    if fn:
        try: return fn(alert)
        except: pass
    
    groups = ' '.join(alert.get('rule_groups', []) or []).lower()
    desc = (alert.get('rule_description', '') or '').lower()
    level = int(alert.get('rule_level', 0) or 0)
    
    if 'authentication_failed' in groups: return f"🔑 Échec de connexion sur {format_machine(alert.get('agent_name',''))} depuis {format_ip(alert.get('src_ip',''))}"
    if 'authentication_success' in groups: return f"✅ Connexion réussie sur {format_machine(alert.get('agent_name',''))}"
    if 'sudo' in groups: return f"⬆️ Droits administrateur utilisés sur {format_machine(alert.get('agent_name',''))}"
    if 'syscheck' in groups and 'modified' in desc: return f"⚠️ Fichier système modifié sur {format_machine(alert.get('agent_name',''))}"
    if 'rootcheck' in groups or 'trojan' in desc: return f"💀 Fichier suspect détecté sur {format_machine(alert.get('agent_name',''))}"
    if 'firewall' in groups: return f"🔥 Trafic bloqué par le pare-feu depuis {format_ip(alert.get('src_ip',''))}"
    if 'dpkg' in groups: return f"📦 Modification logicielle sur {format_machine(alert.get('agent_name',''))}"
    if 'log file rotated' in desc: return f"📋 Maintenance des journaux sur {format_machine(alert.get('agent_name',''))}"
    
    info = LEVELS_HUMAN.get(min(level,15), LEVELS_HUMAN[0])
    return f"{info['badge']} — {alert.get('rule_description','Événement système')} sur {format_machine(alert.get('agent_name',''))}"

# ============================================================
# APPLICATION FASTAPI
# ============================================================

app = FastAPI(
    title="INTECH SIEM AI Engine",
    description="Moteur IA Machine Learning — RF + XGBoost + MLP + VotingEnsemble (AUC-ROC)",
    version="3.0.0",
    docs_url=None,      # Désactiver Swagger en production
    redoc_url=None,
)

# CORS — restreint au backend uniquement
_ALLOWED_ORIGINS = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in _ALLOWED_ORIGINS],
    allow_methods=["POST", "GET"],
    allow_headers=["*"],
)

# Authentification par clé API
_API_KEY        = os.getenv("AI_ENGINE_API_KEY", "")
_api_key_header = APIKeyHeader(name="X-API-Key", auto_error=False)

def verify_api_key(api_key: str = Security(_api_key_header)):
    if not _API_KEY:
        return  # Clé non configurée : accès libre (développement)
    if not api_key or not secrets.compare_digest(api_key.encode(), _API_KEY.encode()):
        raise HTTPException(status_code=403, detail="Clé API invalide")

class AlertInput(BaseModel):
    rule_id: Optional[str] = ""
    rule_level: int = 0
    rule_description: Optional[str] = ""
    rule_groups: Optional[List[str]] = []
    agent_name: Optional[str] = ""
    agent_ip: Optional[str] = None
    src_ip: Optional[str] = None
    full_log: Optional[str] = None
    firedtimes: int = 1
    location: Optional[str] = None
    decoder_name: Optional[str] = None
    data: Optional[Dict[str, Any]] = {}
    syscheck: Optional[Dict[str, Any]] = {}

class BatchInput(BaseModel):
    alerts: List[AlertInput]

@app.get("/")
def root(_: None = Security(verify_api_key)):
    models_info = {}
    if ML_READY:
        for name, m in metadata.get('models', {}).items():
            models_info[name] = {
                "type": m.get("type", ""),
                "auc_roc": m.get("auc_roc"),
                "metric": m.get("metric", ""),
            }
    return {
        "service": "INTECH SIEM AI Engine",
        "version": "3.0.0",
        "architecture": "RF + XGBoost + MLP (64→32→16) + VotingEnsemble",
        "ml_ready": ML_READY,
        "models": models_info,
    }

@app.get("/health")
def health(_: None = Security(verify_api_key)):
    ens_auc = metadata.get('models', {}).get('ensemble_classifier', {}).get('auc_roc') if ML_READY else None
    cm      = metadata.get('confusion_matrix', {}) if ML_READY else {}
    return {
        "status": "ok",
        "ml_ready": ML_READY,
        "ensemble_auc_roc": ens_auc,
        "confusion_matrix": {
            "TN": cm.get("TN"), "FP": cm.get("FP"),
            "FN": cm.get("FN"), "TP": cm.get("TP"),
            "test_set_size": cm.get("test_set_size"),
        } if cm else None,
    }

@app.get("/models/info")
def models_info(_: None = Security(verify_api_key)):
    if not ML_READY:
        raise HTTPException(503, "Modèles ML non disponibles")
    return metadata

@app.post("/analyze")
def analyze(alert: AlertInput, _: None = Security(verify_api_key)):
    alert_dict = alert.model_dump()
    
    if not ML_READY:
        raise HTTPException(503, "Modèles ML non disponibles — lancez l'entraînement")
    
    # Extraction des features
    X = extract_features(alert_dict)

    # PRÉDICTION 1 — Ensemble (VotingClassifier RF+XGBoost+MLP) — décision principale
    ens_proba    = ensemble_model.predict_proba(X)[0]
    ens_pred     = int(ensemble_model.predict(X)[0])     # 0=bénin, 1=menace
    ens_threat_p = float(ens_proba[1]) * 100             # P(menace) en %

    # PRÉDICTION 2 — Type de menace (RF multi-classes — usage interne)
    threat_pred       = int(threat_model.predict(X)[0])
    threat_proba      = threat_model.predict_proba(X)[0]
    threat_name       = THREAT_NAMES[threat_pred]
    threat_confidence = float(threat_proba[threat_pred]) * 100

    # PRÉDICTION 3 — Score de risque (GradientBoostingRegressor)
    raw_risk   = float(risk_model.predict(X)[0])
    risk_score = int(np.clip(raw_risk, 0, 100))

    # Faux positif : l'ensemble prédit bénin alors que le niveau d'alerte est significatif
    level  = int(alert.rule_level or 0)
    is_fp  = bool(ens_pred == 0 and level >= 7)
    if ens_pred == 0:
        risk_score = min(risk_score, 25)

    # Sévérité basée sur le score de risque
    if risk_score >= 80:   severity = "critique"
    elif risk_score >= 60: severity = "elevee"
    elif risk_score >= 30: severity = "moyenne"
    else:                  severity = "faible"

    # Niveau humain
    level_info = LEVELS_HUMAN.get(min(level, 15), LEVELS_HUMAN[0])

    # Traduction humaine
    human_message = translate_alert(alert_dict)

    # Recommandations basées sur le type de menace
    rec = RECOMMENDATIONS.get(threat_name, RECOMMENDATIONS['normal'])

    # Top 3 menaces probables (depuis le classificateur multi-classes)
    top_threats = sorted(
        [{'threat': THREAT_NAMES[i], 'probability': round(float(p)*100, 1)} for i, p in enumerate(threat_proba)],
        key=lambda x: x['probability'], reverse=True
    )[:3]

    # Raisons du score
    reasons = []
    if level >= 10: reasons.append(f"Niveau d'alerte élevé ({level}/15)")
    if alert.firedtimes > 10: reasons.append(f"Événement répété {alert.firedtimes} fois")
    groups = ' '.join(alert.rule_groups or []).lower()
    if 'authentication_failed' in groups: reasons.append("Multiples échecs d'authentification détectés")
    if 'rootcheck' in groups: reasons.append("Signature rootkit/malware identifiée")
    if alert.src_ip and not alert.src_ip.startswith(('192.168.','10.','127.')): reasons.append(f"IP externe suspecte: {alert.src_ip}")
    if ens_threat_p > 90: reasons.append(f"Ensemble ML très confiant ({ens_threat_p:.0f}%)")

    return {
        # Scores ML
        "risk_score": risk_score,
        "severity": severity,
        "category": threat_name,
        "threat_type": threat_name,

        # Faux positif (détecté par l'Ensemble RF+XGBoost+MLP)
        "is_false_positive": is_fp,
        "false_positive_reason": "Détecté par l'Ensemble (RF + XGBoost + MLP)" if is_fp else None,
        "fp_confidence": round(float(ens_proba[0]) * 100, 1),

        # Classification
        "threat_confidence": round(ens_threat_p, 1),
        "top_threats": top_threats,

        # Recommandations
        "recommendation": rec['message'],
        "actions": rec['actions'],
        "auto_actions": [a['id'] for a in rec['actions'][:1]] if severity in ['critique','elevee'] else [],

        # Traduction humaine
        "human_message": human_message,

        # Niveau traduit
        "level_label": level_info['label'],
        "level_color": level_info['color'],
        "level_badge": level_info['badge'],
        "level_description": level_info['description'],

        # Confiance globale (probabilité P(menace) de l'Ensemble)
        "confidence": round(ens_threat_p, 1),
        "reasons": reasons,

        # Méta
        "model_version": "3.0.0",
        "ml_powered": True,
    }

@app.post("/analyze/batch")
def analyze_batch(batch: BatchInput, _: None = Security(verify_api_key)):
    results = []
    critiques = 0
    faux_positifs = 0
    for alert in batch.alerts:
        try:
            result = analyze(alert)
            results.append({"success": True, "data": result})
            if result.get('severity') == 'critique': critiques += 1
            if result.get('is_false_positive'): faux_positifs += 1
        except Exception as e:
            results.append({"success": False, "error": str(e)})
    return {
        "results": results,
        "stats": {
            "total": len(results),
            "critiques": critiques,
            "faux_positifs": faux_positifs,
            "taux_fp": round(faux_positifs/max(len(results),1)*100, 1)
        }
    }

@app.get("/levels")
def get_levels(_: None = Security(verify_api_key)):
    return LEVELS_HUMAN

@app.get("/threats")
def get_threats(_: None = Security(verify_api_key)):
    return {k: v for k, v in THREAT_NAMES.items()}

if __name__ == "__main__":
    uvicorn.run(
        "app:app",
        host="0.0.0.0",
        port=int(os.getenv("PORT", 8000)),
        reload=os.getenv("NODE_ENV", "production") != "production",
    )
