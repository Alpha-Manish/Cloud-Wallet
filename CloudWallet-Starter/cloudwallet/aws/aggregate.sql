SELECT "date", department, service, SUM(cost_usd) AS cost_usd
FROM cloudwallet.billing
GROUP BY "date", department, service
ORDER BY "date", department, service;
