-- CloudWallet RBAC & Multi-Client Migration 002
-- Migrates admin -> owner, viewer -> client, adds subaccounts, clients, user auth, and assignments.

-- 1. Drop old role check constraint and migrate existing memberships explicitly
ALTER TABLE company_members DROP CONSTRAINT IF EXISTS company_members_role_check;

UPDATE company_members SET role = 'owner' WHERE role = 'admin';
UPDATE company_members SET role = 'client' WHERE role = 'viewer';

ALTER TABLE company_members
  ADD COLUMN IF NOT EXISTS password_hash TEXT,
  ADD COLUMN IF NOT EXISTS title TEXT NOT NULL DEFAULT '';

ALTER TABLE company_members
  ADD CONSTRAINT company_members_role_check CHECK (role IN ('owner', 'cfo', 'client'));

-- 2. Clients table (managed by Owner, assigned to departments & client users)
CREATE TABLE IF NOT EXISTS clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  contact_email TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  archived_at TIMESTAMPTZ,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, name)
);

CREATE INDEX IF NOT EXISTS idx_clients_company ON clients (company_id, is_active);

-- 3. Explicit member <-> department & client assignments for User/Client scoping
CREATE TABLE IF NOT EXISTS member_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES company_members(id) ON DELETE CASCADE,
  department_id UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  client_id UUID REFERENCES clients(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (member_id, department_id)
);

CREATE INDEX IF NOT EXISTS idx_member_assignments_member ON member_assignments (member_id);
CREATE INDEX IF NOT EXISTS idx_member_assignments_dept ON member_assignments (department_id);

-- 4. Support subaccounts on financial_accounts (managed by CFO)
ALTER TABLE financial_accounts
  ADD COLUMN IF NOT EXISTS parent_account_id UUID REFERENCES financial_accounts(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_financial_accounts_parent ON financial_accounts (parent_account_id);

-- 5. Optional client_id on transactions for client-level attribution
ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS client_id UUID REFERENCES clients(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_client ON transactions (company_id, client_id);
