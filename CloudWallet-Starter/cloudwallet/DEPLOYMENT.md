# CloudWallet — Local & AWS Deployment Guide

## 1. Local Development Setup

### Prerequisites
- Node.js 20+ (`node -v`)
- Optional: local PostgreSQL 15+ (if not installed, the backend defaults to `DB_MODE=local-pglite` for zero-install local development)

### Step A: Start the `cloudwallet-api` Backend
```bash
cd backend
npm install
# Optional: copy .env.example to .env and customize
npm run dev
```
By default, `npm run dev` runs on `http://127.0.0.1:4000` with:
- `DB_MODE=local-pglite` (persisted in `backend/.local-pgdata`)
- `AUTH_MODE=dev-bypass` (local development only; never permitted in AWS Lambda or `NODE_ENV=production`)
- Automatic migration, default company/categories/departments/accounts seed, and idempotent import of `data/billing.csv` (126 rows, `$147.93`).

To use a local PostgreSQL server instead:
```bash
export DB_MODE=postgres
export DATABASE_URL=postgresql://postgres:yourpass@127.0.0.1:5432/cloudwallet
export PGSSLMODE=disable
npm run migrate
npm run seed
npm run import:synthetic
npm run dev
```

### Step B: Start the Frontend
```bash
# From cloudwallet/
npm install
npm run dev
```
Open `http://127.0.0.1:5173`.

---

## 2. AWS Production Architecture & Billable Infrastructure

Before deploying `backend/template.yaml`, review the AWS resources that incur charges:
1. **Amazon RDS for PostgreSQL** (e.g. `db.t4g.micro` Single-AZ in private subnets — ~$12–$15/month).
2. **VPC Networking**:
   - Private subnets for RDS and Lambda.
   - If Lambda uses AWS Secrets Manager over the public endpoint, either a **VPC Interface Endpoint for Secrets Manager** (~$7.20/month) or a **NAT Gateway** (~$32/month + data) is required, OR pass DB credentials via encrypted SSM/Lambda env config if avoiding NAT/endpoint cost.
3. **AWS Lambda (`cloudwallet-api` & `cloudwallet-migration-runner`)**: Pay-per-request (free tier covers 1M requests/month). Configured with `ReservedConcurrentExecutions: 10` and `PG_POOL_MAX: 3` to stay within small RDS connection limits.
4. **Amazon API Gateway HTTP API**: Pay-per-request (~$1.00 per million requests) with **Cognito JWT Authorizer**.
5. **Amazon Cognito User Pool**: Free tier up to 50,000 MAUs.

---

## 3. AWS Setup & Deployment Steps

### Step 1: RDS & Security Groups
1. Launch Amazon RDS for PostgreSQL (15+) in private VPC subnets (`PubliclyAccessible: false`).
2. Download the AWS RDS CA bundle (`global-bundle.pem`) into `backend/certs/global-bundle.pem`:
   ```bash
   mkdir -p backend/certs
   curl -o backend/certs/global-bundle.pem https://truststore.pki.rds.amazonaws.com/global-bundle/global-bundle.pem
   ```
3. The SAM template creates `LambdaSecurityGroup` and adds an ingress rule (`RdsIngressFromLambda`) on `RdsSecurityGroupId` allowing TCP port `5432` from `LambdaSecurityGroup`.

### Step 2: Amazon Cognito
1. Create a Cognito User Pool + App Client (enable Hosted UI or SRP sign-in, configure callback URL for your frontend).
2. Note `CognitoUserPoolId` and `CognitoAppClientId`.
3. After running the seed script, map each Cognito user's `sub` and `email` into the `company_members` table with role `'admin'` or `'viewer'`.

### Step 3: Deploy with AWS SAM
```bash
cd backend
sam build
sam deploy --guided
```
Provide `VpcId`, `PrivateSubnetIds`, `RdsSecurityGroupId`, `DbHost`, `DbPasswordSecretArn`, `CognitoUserPoolId`, `CognitoAppClientId`, and `CorsAllowOrigin`.

### Step 4: Initialize Database Inside the VPC
Invoke `cloudwallet-migration-runner` via AWS CLI:
```bash
aws lambda invoke --function-name cloudwallet-migration-runner --payload '{"action":"migrate"}' out.json
aws lambda invoke --function-name cloudwallet-migration-runner --payload '{"action":"seed"}' out.json
aws lambda invoke --function-name cloudwallet-migration-runner --payload '{"action":"import_synthetic"}' out.json
```

### Step 5: Configure Frontend
Set public environment variables (no secrets!) in `.env.production`:
```env
VITE_API_BASE_URL=https://YOUR_API_ID.execute-api.us-east-1.amazonaws.com
VITE_COGNITO_REGION=us-east-1
VITE_COGNITO_USER_POOL_ID=us-east-1_XXXXXXXXX
VITE_COGNITO_APP_CLIENT_ID=XXXXXXXXXXXXXXXXXXXXXXXXXX
VITE_COGNITO_DOMAIN=https://your-domain.auth.us-east-1.amazoncognito.com
VITE_AUTH_MODE=cognito
```
Build with `npm run build` and host `dist/` on S3 + CloudFront or Amplify Hosting.
