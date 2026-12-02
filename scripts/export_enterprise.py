"""Export explicitly labeled synthetic previews; requires no private corpus."""
import json
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from backend.enterprise import DATA, investigate

target = Path(__file__).resolve().parent.parent / 'docs' / 'enterprise.json'
target.write_text(json.dumps({c['id']: investigate(c['id']) for c in DATA['cases']}, indent=2), encoding='utf-8')
print(f"Exported {len(DATA['cases'])} synthetic previews; no model calls or real ERP data.")
