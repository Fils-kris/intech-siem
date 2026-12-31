"""Vérification de l'installation"""
import sys
print(f"Python: {sys.version}")

try:
    import numpy as np; print(f"✅ NumPy: {np.__version__}")
    import pandas as pd; print(f"✅ Pandas: {pd.__version__}")
    import sklearn; print(f"✅ scikit-learn: {sklearn.__version__}")
    import joblib; print(f"✅ joblib: {joblib.__version__}")
    import fastapi; print(f"✅ FastAPI: {fastapi.__version__}")
    import uvicorn; print(f"✅ Uvicorn installé")
except ImportError as e:
    print(f"❌ Erreur: {e}")
    sys.exit(1)

# Vérifier les modèles
import os
models = ['threat_classifier.pkl','fp_detector.pkl','risk_scorer.pkl','metadata.json']
for m in models:
    path = os.path.join('models', m)
    if os.path.exists(path):
        print(f"✅ Modèle: {m}")
    else:
        print(f"⚠️  Modèle manquant: {m} — lancez: python training/train_models.py")

print("\n✅ Installation vérifiée — lancez: uvicorn app:app --port 8000")
