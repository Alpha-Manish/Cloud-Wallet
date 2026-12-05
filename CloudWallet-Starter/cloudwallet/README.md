# CloudWallet

An educational FinOps simulator built with React, Vite, Python, S3, Athena and Lambda.

The included snapshot covers November 1–14, 2026. It contains synthetic data and illustrative USD rates. Forecasting assumes these are consecutive complete billing days in one month. Each selected department has a complete series. The dashboard is deliberately scoped to this dataset and month.

## Step 1 — Run the dashboard on your computer

Install Node.js 22.12 or newer from https://nodejs.org/en/download. Open a new terminal after installing it.

Extract the ZIP, open the cloudwallet folder in VS Code, and select Terminal > New Terminal. Confirm the terminal is inside the folder that contains package.json.

```bash
node --version
npm --version
npm install
npm run dev
```

Open the Local URL printed by Vite, normally http://127.0.0.1:5173. Keep the terminal running. Use Ctrl+C to stop it.

If PowerShell blocks npm.ps1, choose Command Prompt as the VS Code terminal profile, then run these commands there.

The initial screen shows all three departments, the monthly forecast, a budget input, a spending chart, and configuration A/B inputs. Select Analytics to see the query spike on November 12. Expand View daily amounts for exact chart values. Reducing configuration B's hours from 720 to 240 saves $48 per month when the remaining inputs match A.

The dashboard uses the included public/summary.json. Python is only needed to regenerate the dataset. No AWS credentials belong in React or public/.

## Step 2 — Prepare the AWS account

Use an account identity that can create S3 buckets, Athena queries and Glue catalog tables, Lambda functions and execution roles, and billing budgets. Student lab accounts may require the lab's existing role or instructor permissions.

Check Billing and Cost Management for your account plan, remaining credit, expiry and service eligibility. Keep resources in one region, for example Asia Pacific (Mumbai), if all required services are available to your account there.

In AWS Budgets, create a monthly cost budget named CloudWallet-demo with an amount suited to your remaining credit, for example $1. Add an actual-spend email alert and confirm any email subscription AWS requests. Review the cost calculation options if you want to track usage before credits. Billing alerts depend on billing updates and can arrive after spending occurs.

The simulator's budget input only changes the displayed simulation.

## Step 3 — Upload billing data to S3

1. Open Amazon S3 and choose Create bucket.
2. Choose a globally unique name such as cloudwallet-demo-YOUR_SUFFIX and your selected region.
3. Keep Block all public access enabled. Keep default SSE-S3 encryption for this exercise. Create the bucket.
4. Inside the bucket create folders raw, athena-results and dashboard.
5. Upload data/billing.csv into raw/.

Expected object path is s3://YOUR_BUCKET/raw/billing.csv. Keep only this billing file inside raw/ because the table reads that folder.

Optional regeneration, using Python 3 on your computer, also resets public/summary.json to the local snapshot.

```bash
python scripts/generate_data.py
```

## Step 4 — Query with Athena

1. Open Athena in the same region and choose the SQL query editor.
2. Choose the AWS Glue Data Catalog, usually called AwsDataCatalog.
3. Under the workgroup/query settings, set the S3 query result location to s3://YOUR_BUCKET/athena-results/. A workgroup setting may override a client setting. Keep results in this folder for Lambda's policy.
4. Open aws/table.sql in VS Code and replace YOUR_BUCKET with your bucket name.
5. Run the CREATE DATABASE statement by itself, then run the CREATE EXTERNAL TABLE statement by itself. Athena executes one statement per query.
6. Run aws/aggregate.sql. A successful result has 126 rows.
7. Copy the S3 location of that successful SELECT query's CSV result. Use the actual key shown in S3 or query details. A workgroup may add subfolders.

Athena uses the Glue Data Catalog for this table definition. This exercise defines it directly using SQL. The console identity running the query needs appropriate Athena, Glue metadata and S3 read/write permissions. If you see AccessDenied, inspect the denied action and ask your lab administrator for the missing permission.

Official references

- https://docs.aws.amazon.com/athena/latest/ug/csv-serde.html
- https://docs.aws.amazon.com/athena/latest/ug/understanding-tables-databases-and-the-data-catalog.html

## Step 5 — Process the query output with Lambda

1. Open Lambda in your chosen region. Create a function named cloudwallet-summary using Author from scratch and an available Python 3 runtime, such as Python 3.12.
2. Create a new execution role with basic Lambda logging permissions, or use your lab's assigned execution role.
3. Paste aws/lambda_function.py into lambda_function.py. Confirm the handler is lambda_function.lambda_handler. Choose Deploy.
4. In the function's execution role, add an inline policy using aws/lambda-policy.json. Replace every YOUR_BUCKET with your exact bucket name. Retain the basic logging permissions.
5. Set the timeout to 30 seconds. Keep the default network configuration and avoid adding a VPC for this exercise.
6. Create a test event from aws/test-event.json. Set bucket to your bucket name and result_key to the successful Athena SELECT CSV's exact S3 key, including subfolders under athena-results/.
7. Run Test. Expect rows = 126 and output_key = dashboard/summary.json.
8. Open S3 and download dashboard/summary.json.
9. Replace the project's public/summary.json with that downloaded file. Refresh the dashboard. Its footer should show AWS Athena processed by Lambda.

This workflow processes and validates the grouped billing rows in Lambda. React computes display totals, forecasts, anomalies and budget statuses. AWS refresh is manual. The Lambda is invoked only after the Athena query succeeds. Repeating it replaces the same snapshot. Wait for completion before downloading.

Official references

- https://docs.aws.amazon.com/lambda/latest/dg/python-handler.html
- https://docs.aws.amazon.com/lambda/latest/dg/lambda-intro-execution-role.html

## Step 6 — Verify the demonstration

1. Confirm the total CSV cost matches the sum of the Athena cost_usd result and the dashboard's all-department spend to date, allowing rounding to cents.
2. Select Analytics. Confirm a query anomaly appears for November 12.
3. Set the simulated budget above spend to date and below the monthly forecast. Expect Projected to exceed budget.
4. Set it below spend to date. Expect Budget exceeded.
5. In the configuration comparison, use two instances at $0.05/hour with A at 720 hours and B at 240 hours. Keep storage and query inputs equal. Expect $48 monthly and $576 annual savings.
6. Change B to 720 hours. Expect zero savings.
7. Test a narrow browser window and expand View daily amounts.

## Step 7 — Build and close the demo

```bash
npm run build
npm run preview
```

Open the preview URL printed by Vite. The production files are in dist/.

Keep the source ZIP, your final summary.json and the screenshots required for your submission. Remove the project S3 objects and bucket, Lambda function and its dedicated role/policy, project CloudWatch log group and Glue catalog table/database when no longer needed. Remove only resources you created for this project. Review account costs and credits afterward.

## Project structure

| File | Purpose |
| --- | --- |
| src/main.jsx | Interactive React dashboard |
| src/model.js | Forecast, anomaly and comparison calculations |
| src/style.css | Responsive dashboard layout |
| public/summary.json | Dashboard snapshot, replaced after an AWS refresh |
| data/billing.csv | Synthetic source billing |
| scripts/generate_data.py | Repeatable billing generation |
| aws/table.sql | Athena database and external table |
| aws/aggregate.sql | Grouped billing query |
| aws/lambda_function.py | S3 result validation and snapshot generation |
| aws/lambda-policy.json | Scoped S3 permissions for the Lambda role |
| aws/test-event.json | Manual Lambda event template |

## Scope and verification

This starter includes the local app and AWS setup files. Your AWS resources must be configured in your account. Live AWS deployment has not been verified. Unit prices are editable assumptions. The calculator models compute hours, storage and Athena scan volume. It does not calculate taxes, currency conversion, account credits, tiered discounts or a complete AWS invoice.

Cost Explorer can be demonstrated separately in the AWS billing console when account data is available. QuickSight can be added after this core workflow is complete if the assignment requires it and your account permits it. Check applicable pricing before activating optional subscriptions.
