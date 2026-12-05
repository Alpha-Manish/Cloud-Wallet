import { writeAuditLog } from '../audit.js';
import { HttpError, isClientRole, requireRole } from '../auth.js';
import { isUuid } from '../http.js';
import { hashPassword, signSessionToken, verifyPassword } from '../password.js';

const ALLOWED_ROLES = ['owner', 'cfo', 'client'];

export async function loginUser(db, body) {
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!email || !password) {
    throw new HttpError(400, 'Email and password are required.', 'INVALID_CREDENTIALS');
  }

  const res = await db.query(
    `SELECT m.id, m.company_id, m.cognito_sub, m.email, m.display_name, m.role, m.title,
            m.password_hash, m.is_active, c.name AS company_name, c.currency
     FROM company_members m
     JOIN companies c ON c.id = m.company_id
     WHERE LOWER(m.email) = $1
     ORDER BY m.created_at ASC
     LIMIT 1`,
    [email]
  );

  if (res.rows.length === 0) {
    throw new HttpError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
  }

  const member = res.rows[0];
  if (!member.is_active) {
    throw new HttpError(403, 'This account has been deactivated by the Owner.', 'ACCOUNT_INACTIVE');
  }
  if (!verifyPassword(password, member.password_hash)) {
    throw new HttpError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
  }

  const token = signSessionToken({
    sub: member.cognito_sub || member.id,
    memberId: member.id,
    email: member.email,
    companyId: member.company_id,
    role: member.role,
  });

  const assignRes = await db.query(
    `SELECT department_id, client_id FROM member_assignments WHERE member_id = $1`,
    [member.id]
  );

  return {
    token,
    user: {
      memberId: member.id,
      sub: member.cognito_sub,
      email: member.email,
      name: member.display_name,
      title: member.title || '',
      companyId: member.company_id,
      companyName: member.company_name,
      currency: member.currency,
      role: member.role,
      assignedDepartmentIds: assignRes.rows.map((r) => r.department_id),
      assignedClientIds: [...new Set(assignRes.rows.map((r) => r.client_id).filter(Boolean))],
    },
  };
}

/**
 * Public registration: NEVER grants privileged roles (always 'client').
 */
export async function registerClientUser(db, body) {
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const displayName = typeof body.display_name === 'string' ? body.display_name.trim() : '';

  if (!email || !email.includes('@')) {
    throw new HttpError(400, 'A valid email address is required.');
  }
  if (password.length < 8) {
    throw new HttpError(400, 'Password must be at least 8 characters.');
  }
  if (!displayName) {
    throw new HttpError(400, 'Display name is required.');
  }

  return db.withTransaction(async (tx) => {
    const compRes = await tx.query('SELECT id FROM companies ORDER BY created_at ASC LIMIT 1');
    if (compRes.rows.length === 0) {
      throw new HttpError(400, 'No company workspace initialized yet.');
    }
    const companyId = compRes.rows[0].id;

    const dup = await tx.query(
      'SELECT id FROM company_members WHERE company_id = $1 AND LOWER(email) = $2',
      [companyId, email]
    );
    if (dup.rows.length > 0) {
      throw new HttpError(409, 'An account with this email already exists.', 'DUPLICATE_EMAIL');
    }

    const sub = `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const ins = await tx.query(
      `INSERT INTO company_members (company_id, cognito_sub, email, display_name, role, title, password_hash, is_active)
       VALUES ($1, $2, $3, $4, 'client', 'Registered Client', $5, TRUE)
       RETURNING id, company_id, cognito_sub, email, display_name, role, title`,
      [companyId, sub, email, displayName, hashPassword(password)]
    );
    const created = ins.rows[0];

    await writeAuditLog(tx, {
      companyId,
      actor: { sub, name: displayName, email },
      action: 'created',
      recordType: 'user',
      recordId: created.id,
      description: `Self-registered client user ${email} (role: client)`,
    });

    const token = signSessionToken({
      sub,
      memberId: created.id,
      email: created.email,
      companyId,
      role: 'client',
    });

    return {
      token,
      user: {
        memberId: created.id,
        sub,
        email: created.email,
        name: created.display_name,
        title: created.title,
        companyId,
        role: 'client',
        assignedDepartmentIds: [],
        assignedClientIds: [],
      },
    };
  });
}

// --- OWNER: USER & ROLE MANAGEMENT ---
export async function listUsers(db, auth) {
  requireRole(auth, ['owner']);
  const res = await db.query(
    `SELECT m.id, m.company_id, m.cognito_sub, m.email, m.display_name, m.role, m.title, m.is_active, m.created_at, m.updated_at
     FROM company_members m
     WHERE m.company_id = $1
     ORDER BY m.created_at ASC`,
    [auth.companyId]
  );

  const assignRes = await db.query(
    `SELECT ma.member_id, ma.department_id, d.name AS department_name, ma.client_id, c.name AS client_name
     FROM member_assignments ma
     JOIN departments d ON d.id = ma.department_id
     LEFT JOIN clients c ON c.id = ma.client_id
     WHERE ma.company_id = $1`,
    [auth.companyId]
  );

  const assignMap = new Map();
  for (const row of assignRes.rows) {
    if (!assignMap.has(row.member_id)) assignMap.set(row.member_id, []);
    assignMap.get(row.member_id).push({
      department_id: row.department_id,
      department_name: row.department_name,
      client_id: row.client_id,
      client_name: row.client_name,
    });
  }

  return res.rows.map((u) => ({
    ...u,
    assignments: assignMap.get(u.id) || [],
  }));
}

export async function createUser(db, auth, body) {
  requireRole(auth, ['owner']);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const displayName = typeof body.display_name === 'string' ? body.display_name.trim() : '';
  const role = ALLOWED_ROLES.includes(body.role) ? body.role : null;
  const password = typeof body.password === 'string' ? body.password : '';
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const departmentIds = Array.isArray(body.department_ids) ? body.department_ids.filter(isUuid) : [];
  const clientId = isUuid(body.client_id) ? body.client_id : null;

  if (!email || !email.includes('@')) throw new HttpError(400, 'Valid email is required.');
  if (!displayName) throw new HttpError(400, 'Display name is required.');
  if (!role) throw new HttpError(400, `Role must be one of: ${ALLOWED_ROLES.join(', ')}`);
  if (password.length < 8) throw new HttpError(400, 'Initial password must be at least 8 characters.');

  return db.withTransaction(async (tx) => {
    const dup = await tx.query(
      'SELECT id FROM company_members WHERE company_id = $1 AND LOWER(email) = $2',
      [auth.companyId, email]
    );
    if (dup.rows.length > 0) throw new HttpError(409, `User ${email} already exists.`, 'DUPLICATE_EMAIL');

    const sub = `user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const ins = await tx.query(
      `INSERT INTO company_members (company_id, cognito_sub, email, display_name, role, title, password_hash, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
       RETURNING id, company_id, cognito_sub, email, display_name, role, title, is_active, created_at, updated_at`,
      [auth.companyId, sub, email, displayName, role, title, hashPassword(password)]
    );
    const created = ins.rows[0];

    for (const deptId of departmentIds) {
      await tx.query(
        `INSERT INTO member_assignments (company_id, member_id, department_id, client_id)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (member_id, department_id) DO UPDATE SET client_id = EXCLUDED.client_id`,
        [auth.companyId, created.id, deptId, clientId]
      );
    }

    await writeAuditLog(tx, {
      companyId: auth.companyId,
      actor: auth,
      action: 'created',
      recordType: 'user',
      recordId: created.id,
      description: `Created user ${email} with role "${role}" (${departmentIds.length} department assignments)`,
      metadata: { role, departmentIds, clientId },
    });

    return created;
  });
}

export async function updateUser(db, auth, id, body) {
  requireRole(auth, ['owner']);
  if (!isUuid(id)) throw new HttpError(400, 'Invalid user ID.');

  const displayName = typeof body.display_name === 'string' ? body.display_name.trim() : '';
  const role = ALLOWED_ROLES.includes(body.role) ? body.role : null;
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const isActive = body.is_active !== false;
  const departmentIds = Array.isArray(body.department_ids) ? body.department_ids.filter(isUuid) : null;
  const clientId = isUuid(body.client_id) ? body.client_id : null;

  if (!displayName) throw new HttpError(400, 'Display name is required.');
  if (!role) throw new HttpError(400, `Role must be one of: ${ALLOWED_ROLES.join(', ')}`);

  return db.withTransaction(async (tx) => {
    const curRes = await tx.query(
      'SELECT * FROM company_members WHERE id = $1 AND company_id = $2',
      [id, auth.companyId]
    );
    if (curRes.rows.length === 0) throw new HttpError(404, 'User not found.');
    const cur = curRes.rows[0];

    // Prevent Owner from accidentally locking themselves out
    if (cur.id === auth.memberId && (role !== 'owner' || !isActive)) {
      throw new HttpError(400, 'You cannot downgrade or deactivate your own active Owner account.');
    }

    const upd = await tx.query(
      `UPDATE company_members
       SET display_name = $1, role = $2, title = $3, is_active = $4, updated_at = NOW()
       WHERE id = $5 AND company_id = $6
       RETURNING id, company_id, cognito_sub, email, display_name, role, title, is_active, created_at, updated_at`,
      [displayName, role, title, isActive, id, auth.companyId]
    );

    if (departmentIds !== null) {
      await tx.query('DELETE FROM member_assignments WHERE member_id = $1 AND company_id = $2', [id, auth.companyId]);
      for (const deptId of departmentIds) {
        await tx.query(
          `INSERT INTO member_assignments (company_id, member_id, department_id, client_id)
           VALUES ($1, $2, $3, $4)`,
          [auth.companyId, id, deptId, clientId]
        );
      }
    }

    await writeAuditLog(tx, {
      companyId: auth.companyId,
      actor: auth,
      action: 'updated',
      recordType: 'user',
      recordId: id,
      description: `Updated user ${cur.email}: role=${role}, active=${isActive}`,
      metadata: { prevRole: cur.role, newRole: role, isActive, departmentIds },
    });

    return upd.rows[0];
  });
}

// --- CLIENTS (Owner manages, CFO reads, Client sees assigned) ---
export async function listClients(db, auth) {
  if (isClientRole(auth)) {
    if (!auth.assignedClientIds.length) return [];
    const res = await db.query(
      `SELECT * FROM clients WHERE company_id = $1 AND id = ANY($2::uuid[]) ORDER BY name ASC`,
      [auth.companyId, auth.assignedClientIds]
    );
    return res.rows;
  }

  const res = await db.query(
    `SELECT c.*,
       (SELECT COUNT(*)::int FROM member_assignments ma WHERE ma.client_id = c.id) AS member_count,
       (SELECT COUNT(*)::int FROM transactions t WHERE t.client_id = c.id) AS transaction_count
     FROM clients c
     WHERE c.company_id = $1
     ORDER BY c.is_active DESC, c.name ASC`,
    [auth.companyId]
  );
  return res.rows;
}

export async function createClient(db, auth, body) {
  requireRole(auth, ['owner']);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) throw new HttpError(400, 'Client name is required.');
  const contactEmail = typeof body.contact_email === 'string' ? body.contact_email.trim() : '';
  const notes = typeof body.notes === 'string' ? body.notes.trim() : '';

  return db.withTransaction(async (tx) => {
    const dup = await tx.query(
      'SELECT id FROM clients WHERE company_id = $1 AND LOWER(name) = LOWER($2)',
      [auth.companyId, name]
    );
    if (dup.rows.length > 0) throw new HttpError(409, `Client "${name}" already exists.`, 'DUPLICATE_NAME');

    const res = await tx.query(
      `INSERT INTO clients (company_id, name, contact_email, notes, is_active)
       VALUES ($1, $2, $3, $4, TRUE) RETURNING *`,
      [auth.companyId, name, contactEmail, notes]
    );
    const client = res.rows[0];

    await writeAuditLog(tx, {
      companyId: auth.companyId,
      actor: auth,
      action: 'created',
      recordType: 'client',
      recordId: client.id,
      description: `Created client "${name}"`,
    });
    return client;
  });
}

export async function updateClient(db, auth, id, body) {
  requireRole(auth, ['owner']);
  if (!isUuid(id)) throw new HttpError(400, 'Invalid client ID.');
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) throw new HttpError(400, 'Client name is required.');
  const contactEmail = typeof body.contact_email === 'string' ? body.contact_email.trim() : '';
  const notes = typeof body.notes === 'string' ? body.notes.trim() : '';
  const isActive = body.is_active !== false;

  return db.withTransaction(async (tx) => {
    const res = await tx.query(
      `UPDATE clients
       SET name = $1, contact_email = $2, notes = $3, is_active = $4,
           archived_at = CASE WHEN $4 = FALSE AND archived_at IS NULL THEN NOW() WHEN $4 = TRUE THEN NULL ELSE archived_at END,
           version = version + 1, updated_at = NOW()
       WHERE id = $5 AND company_id = $6
       RETURNING *`,
      [name, contactEmail, notes, isActive, id, auth.companyId]
    );
    if (res.rows.length === 0) throw new HttpError(404, 'Client not found.');

    await writeAuditLog(tx, {
      companyId: auth.companyId,
      actor: auth,
      action: 'updated',
      recordType: 'client',
      recordId: id,
      description: `Updated client "${name}" (Active: ${isActive})`,
    });
    return res.rows[0];
  });
}
