-- Replace YOUR_BUCKET in the LOCATION before running.
CREATE DATABASE IF NOT EXISTS cloudwallet;

CREATE EXTERNAL TABLE IF NOT EXISTS cloudwallet.billing (
  `date` string,
  department string,
  service string,
  usage_quantity double,
  usage_unit string,
  unit_price_usd double,
  cost_usd double
)
ROW FORMAT SERDE 'org.apache.hadoop.hive.serde2.OpenCSVSerde'
WITH SERDEPROPERTIES ('separatorChar' = ',', 'quoteChar' = '"')
STORED AS TEXTFILE
LOCATION 's3://YOUR_BUCKET/raw/'
TBLPROPERTIES ('skip.header.line.count' = '1');
