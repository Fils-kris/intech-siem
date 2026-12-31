"""
INTECH SIEM — Génération du dataset d'entraînement
Compatible Windows & Linux
"""
import os, sys, numpy as np, pandas as pd, random

# Chemin compatible Windows/Linux
BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
DATA_DIR = os.path.join(BASE_DIR, 'data')
os.makedirs(DATA_DIR, exist_ok=True)

random.seed(42)
np.random.seed(42)

THREAT_PATTERNS = {
    'brute_force': {
        'rule_ids':['5710','5711','5712','5716','5717'],
        'rule_levels':[5,6,7,8,9,10],
        'groups':['authentication_failed','syslog','sshd'],
        'firedtimes_range':(5,200),
        'has_src_ip':True,'src_ip_external':0.8,
        'label':'brute_force','severity':'elevee','is_fp_prob':0.02,'weight':200,
    },
    'rootkit': {
        'rule_ids':['510','511'],
        'rule_levels':[7,8,9,10,11,12],
        'groups':['ossec','rootcheck'],
        'firedtimes_range':(1,5),
        'has_src_ip':False,
        'label':'rootkit','severity':'critique','is_fp_prob':0.05,'weight':50,
    },
    'intrusion': {
        'rule_ids':['40101','40102','31101','31103'],
        'rule_levels':[9,10,11,12,13],
        'groups':['web','attack','sql_injection'],
        'firedtimes_range':(1,30),
        'has_src_ip':True,'src_ip_external':0.9,
        'label':'intrusion','severity':'critique','is_fp_prob':0.03,'weight':80,
    },
    'privilege_escalation': {
        'rule_ids':['5402','5403'],
        'rule_levels':[3,4,5,6,7,8],
        'groups':['syslog','sudo'],
        'firedtimes_range':(1,20),
        'has_src_ip':False,
        'label':'privilege_escalation','severity':'moyenne','is_fp_prob':0.30,'weight':150,
    },
    'integrity_violation': {
        'rule_ids':['550','551','554','553'],
        'rule_levels':[5,6,7,8],
        'groups':['ossec','syscheck','syscheck_entry_modified'],
        'firedtimes_range':(1,100),
        'has_src_ip':False,
        'label':'integrity_violation','severity':'elevee','is_fp_prob':0.20,'weight':180,
    },
    'firewall_block': {
        'rule_ids':['100002','100003'],
        'rule_levels':[3,4,5,6],
        'groups':['firewall','pfsense'],
        'firedtimes_range':(1,50),
        'has_src_ip':True,'src_ip_external':0.95,
        'label':'firewall_block','severity':'moyenne','is_fp_prob':0.10,'weight':120,
    },
    'normal_activity': {
        'rule_ids':['591','2902','2930','5501','5502','5715'],
        'rule_levels':[0,1,2,3,4],
        'groups':['ossec','dpkg','pam','syslog'],
        'firedtimes_range':(1,10),
        'has_src_ip':False,
        'label':'normal','severity':'faible','is_fp_prob':0.95,'weight':300,
    },
    'ssh_success': {
        'rule_ids':['5715'],
        'rule_levels':[3],
        'groups':['syslog','sshd','authentication_success'],
        'firedtimes_range':(1,5),
        'has_src_ip':True,'src_ip_external':0.3,
        'label':'normal','severity':'faible','is_fp_prob':0.90,'weight':150,
    },
    'port_scan': {
        'rule_ids':['40113','40114'],
        'rule_levels':[6,7,8],
        'groups':['scan','recon'],
        'firedtimes_range':(10,100),
        'has_src_ip':True,'src_ip_external':0.85,
        'label':'port_scan','severity':'moyenne','is_fp_prob':0.05,'weight':80,
    },
    'ddos': {
        'rule_ids':['40111','40112','31120'],
        'rule_levels':[8,9,10,11,12],
        'groups':['web','ddos','flood'],
        'firedtimes_range':(100,500),
        'has_src_ip':True,'src_ip_external':0.95,
        'label':'ddos','severity':'critique','is_fp_prob':0.01,'weight':60,
    },
}

AGENTS = ['wazuh','intech-app','intech-files','admins','vmdmz']
INTERNAL_IPS = ['192.168.10.10','192.168.10.20','192.168.10.30','192.168.10.40','192.168.20.10']
EXTERNAL_IPS = [f"{random.randint(1,254)}.{random.randint(1,254)}.{random.randint(1,254)}.{random.randint(1,254)}" for _ in range(200)]

def gen_ip(external_prob=0.7):
    return random.choice(EXTERNAL_IPS) if random.random() < external_prob else random.choice(INTERNAL_IPS)

def gen_record(pattern_name, pattern):
    rule_id = random.choice(pattern['rule_ids'])
    rule_level = random.choice(pattern['rule_levels'])
    groups = pattern['groups'].copy()
    firedtimes = random.randint(*pattern['firedtimes_range'])
    is_fp = 1 if random.random() < pattern['is_fp_prob'] else 0
    has_src_ip = pattern.get('has_src_ip', False)
    src_ip = gen_ip(pattern.get('src_ip_external', 0.5)) if has_src_ip else ''
    is_external_ip = 1 if (src_ip and not src_ip.startswith(('192.168.','10.','127.'))) else 0
    is_internal_ip = 1 if (src_ip and src_ip.startswith(('192.168.','10.'))) else 0
    agent = random.choice(AGENTS)
    hour = random.randint(0, 23)
    is_night = 1 if (hour < 6 or hour > 22) else 0
    g = ' '.join(groups)
    label_map = {'normal':0,'brute_force':1,'privilege_escalation':2,'integrity_violation':3,
                 'firewall_block':4,'port_scan':5,'ddos':6,'intrusion':7,'rootkit':8}
    severity_map = {'faible':0,'moyenne':1,'elevee':2,'critique':3}
    return {
        'rule_id':rule_id,'rule_level':rule_level,'level_normalized':rule_level/15.0,
        'firedtimes':firedtimes,'firedtimes_log':np.log1p(firedtimes),
        'has_src_ip':1 if src_ip else 0,'is_external_ip':is_external_ip,'is_internal_ip':is_internal_ip,
        'is_night':is_night,'hour':hour,
        'agent_risk':{'intech-files':0.9,'intech-app':0.7,'admins':0.8,'wazuh':0.3,'vmdmz':0.6}.get(agent,0.5),
        'has_auth_failed':1 if 'authentication_failed' in g else 0,
        'has_rootcheck':1 if 'rootcheck' in g else 0,
        'has_syscheck':1 if 'syscheck' in g else 0,
        'has_sudo':1 if 'sudo' in g else 0,
        'has_firewall':1 if ('firewall' in g or 'pfsense' in g) else 0,
        'has_web':1 if 'web' in g else 0,
        'has_ddos':1 if ('ddos' in g or 'flood' in g) else 0,
        'has_scan':1 if ('scan' in g or 'recon' in g) else 0,
        'has_dpkg':1 if 'dpkg' in g else 0,
        'has_auth_success':1 if 'authentication_success' in g else 0,
        'is_false_positive':is_fp,
        'threat_label':label_map[pattern['label']],
        'severity_label':severity_map[pattern['severity']],
        'threat_name':pattern['label'],
        'severity_name':pattern['severity'],
    }

records = []
for pattern_name, pattern in THREAT_PATTERNS.items():
    for _ in range(pattern['weight']):
        records.append(gen_record(pattern_name, pattern))

# Cas spéciaux
for _ in range(60):
    records.append({'rule_id':'5402','rule_level':random.choice([5,6,7]),'level_normalized':0.4,'firedtimes':random.randint(1,5),'firedtimes_log':np.log1p(2),'has_src_ip':0,'is_external_ip':0,'is_internal_ip':0,'is_night':1,'hour':random.choice([1,2,3,4,23]),'agent_risk':0.8,'has_auth_failed':0,'has_rootcheck':0,'has_syscheck':0,'has_sudo':1,'has_firewall':0,'has_web':0,'has_ddos':0,'has_scan':0,'has_dpkg':0,'has_auth_success':0,'is_false_positive':0,'threat_label':2,'severity_label':2,'threat_name':'privilege_escalation','severity_name':'elevee'})
for _ in range(50):
    records.append({'rule_id':'5711','rule_level':random.choice([5,6]),'level_normalized':0.37,'firedtimes':random.randint(5,20),'firedtimes_log':np.log1p(10),'has_src_ip':1,'is_external_ip':0,'is_internal_ip':1,'is_night':0,'hour':random.randint(8,18),'agent_risk':0.4,'has_auth_failed':1,'has_rootcheck':0,'has_syscheck':0,'has_sudo':0,'has_firewall':0,'has_web':0,'has_ddos':0,'has_scan':0,'has_dpkg':0,'has_auth_success':0,'is_false_positive':1,'threat_label':1,'severity_label':1,'threat_name':'brute_force','severity_name':'moyenne'})
for _ in range(80):
    records.append({'rule_id':'2902','rule_level':random.choice([3,4]),'level_normalized':0.25,'firedtimes':random.randint(1,8),'firedtimes_log':np.log1p(4),'has_src_ip':0,'is_external_ip':0,'is_internal_ip':0,'is_night':0,'hour':random.randint(6,20),'agent_risk':0.4,'has_auth_failed':0,'has_rootcheck':0,'has_syscheck':1,'has_sudo':0,'has_firewall':0,'has_web':0,'has_ddos':0,'has_scan':0,'has_dpkg':1,'has_auth_success':0,'is_false_positive':1,'threat_label':0,'severity_label':0,'threat_name':'normal','severity_name':'faible'})
for _ in range(40):
    records.append({'rule_id':'510','rule_level':random.choice([10,11,12]),'level_normalized':0.8,'firedtimes':random.randint(1,3),'firedtimes_log':np.log1p(2),'has_src_ip':0,'is_external_ip':0,'is_internal_ip':0,'is_night':1,'hour':random.choice([2,3,4]),'agent_risk':0.9,'has_auth_failed':0,'has_rootcheck':1,'has_syscheck':0,'has_sudo':0,'has_firewall':0,'has_web':0,'has_ddos':0,'has_scan':0,'has_dpkg':0,'has_auth_success':0,'is_false_positive':0,'threat_label':8,'severity_label':3,'threat_name':'rootkit','severity_name':'critique'})

random.shuffle(records)
df = pd.DataFrame(records)

out_path = os.path.join(DATA_DIR, 'dataset.csv')
df.to_csv(out_path, index=False)
print(f"✅ Dataset généré: {len(df)} échantillons → {out_path}")
print(f"\nDistribution:")
print(df['threat_name'].value_counts())
print(f"\nFaux positifs: {df['is_false_positive'].mean()*100:.1f}%")
