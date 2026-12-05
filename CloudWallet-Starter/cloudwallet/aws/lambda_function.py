"""Manually invoke with the successful Athena CSV result's bucket and key."""
import csv
import io
import json
import math
from datetime import date
import boto3

s3 = boto3.client('s3')


def lambda_handler(event, context):
    bucket = event['bucket']
    key = event['result_key']
    if not key.startswith('athena-results/') or not key.endswith('.csv'):
        raise ValueError('Select an Athena result CSV under athena-results/.')
    response = s3.get_object(Bucket=bucket, Key=key)
    reader = csv.DictReader(io.StringIO(response['Body'].read().decode('utf-8-sig')))
    rows = []
    for row in reader:
        cost = float(row['cost_usd'])
        date.fromisoformat(row['date'])
        if not math.isfinite(cost) or cost < 0:
            raise ValueError('Costs must be finite and nonnegative.')
        rows.append({'date': row['date'], 'department': row['department'],
                     'service': row['service'], 'cost_usd': cost})
    if not rows:
        raise ValueError('Athena result has no billing rows.')
    summary = {'source': 'AWS Athena processed by Lambda · synthetic billing',
               'currency': 'USD', 'rows': rows}
    s3.put_object(Bucket=bucket, Key='dashboard/summary.json',
                  Body=json.dumps(summary).encode(), ContentType='application/json')
    return {'rows': len(rows), 'output_key': 'dashboard/summary.json'}
