"""Rebuild repeatable illustrative billing and the local dashboard snapshot."""
import csv
import json
import random
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
rng = random.Random(8)
rows = []
for day in range(14):
    for department in ['Engineering', 'Analytics', 'Marketing']:
        for service, unit, price, base in [
            ('Compute', 'instance_hour', 0.05, 48),
            ('Storage', 'GB_day', 0.023 / 30, 100),
            ('Queries', 'TB_scanned', 5, 0.18),
        ]:
            quantity = round(base * rng.uniform(0.8, 1.2), 4)
            if day == 11 and department == 'Analytics' and service == 'Queries':
                quantity *= 8
            rows.append(dict(date=str(date(2026, 11, 1) + timedelta(days=day)),
                             department=department, service=service,
                             usage_quantity=quantity, usage_unit=unit,
                             unit_price_usd=price, cost_usd=round(quantity * price, 6)))
(ROOT / 'data').mkdir(exist_ok=True)
with (ROOT / 'data/billing.csv').open('w', newline='') as handle:
    writer = csv.DictWriter(handle, fieldnames=rows[0].keys())
    writer.writeheader()
    writer.writerows(rows)
summary = {'source': 'Local synthetic billing', 'currency': 'USD',
           'rows': [{key: row[key] for key in ['date', 'department', 'service', 'cost_usd']} for row in rows]}
(ROOT / 'public/summary.json').write_text(json.dumps(summary, indent=2))
print(f'Generated {len(rows)} billing rows and public/summary.json')
