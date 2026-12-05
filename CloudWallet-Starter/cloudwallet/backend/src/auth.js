import { verifySessionToken } from './password.js';

/**
 * Authentication, RBAC (owner, cfo, client), and client-scoping for CloudWallet API.
 */

export class HttpError extends Error {
  constructor(statusCode, message, code = 'BAD_REQUEST', details = null) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function isDevBypassAllowed() {
  if (process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NODE_ENV === 'production') {
    return false;
  }
  return process.env.AUTH_MODE === 'dev-bypass';
}

function extractCognitoClaims(event) {
  const jwtClaims = event?.requestContext?.authorizer?.jwt?.claims;
  if (jwtClaims && jwtClaims.sub) {
    return {
      sub: String(jwtClaims.sub),
      email: String(jwtClaims.email || jwtClaims['cognito:username'] || ''),
      name: String(jwtClaims.name || jwtClaims.email || jwtClaims['cognito:username'] || jwtClaims.sub),
    };
  }
  return null;
}

function extractBearerToken(headers = {}) {
  const authHeader = headers.authorization || headers.Authorization || '';
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

export async function authenticateRequest(db, event, headers = {}) {
  let claims = null;
  let authSource = 'cognito';

  const bearer = extractBearerToken(headers);
  if (bearer) {
    const tokenPayload = verifySessionToken(bearer);
    if (!tokenPayload || !tokenPayload.sub) {
      throw new HttpError(401, 'Invalid or expired session token. Please sign in again.', 'INVALID_TOKEN');
    }
    claims = {
      sub: String(tokenPayload.sub),
      email: String(tokenPayload.email || ''),
      companyId: tokenPayload.companyId || null,
    };
    authSource = 'local-session';
  } else {
    claims = extractCognitoClaims(event);
  }

  if (!claims) {
    if (isDevBypassAllowed() && (headers['x-dev-sub'] || headers['x-dev-role'])) {
      const roleMap = {
        owner: 'owner@cloudwallet.local',
        cfo: 'cfo@cloudwallet.local',
        client: 'client.eng@cloudwallet.local',
      };
      const requestedRole = headers['x-dev-role'];
      claims = {
        sub: headers['x-dev-sub'] || '',
        email: headers['x-dev-email'] || roleMap[requestedRole] || '',
      };
      authSource = 'dev-bypass';
    } else {
      throw new HttpError(401, 'Authentication required. Please sign in.', 'UNAUTHORIZED');
    }
  }

  const requestedCompanyId = headers['x-company-id'] || claims.companyId || null;
  let memberResult;

  if (requestedCompanyId) {
    memberResult = await db.query(
      `SELECT m.id, m.company_id, m.cognito_sub, m.email, m.display_name, m.role, m.title, m.is_active,
              c.name AS company_name, c.currency, c.reporting_timezone
       FROM company_members m
       JOIN companies c ON c.id = m.company_id
       WHERE ((m.cognito_sub <> '' AND m.cognito_sub = $1) OR (m.email <> '' AND LOWER(m.email) = LOWER($2)))
         AND m.company_id = $3
         AND m.is_active = TRUE
       LIMIT 1`,
      [claims.sub, claims.email, requestedCompanyId]
    );
  } else {
    memberResult = await db.query(
      `SELECT m.id, m.company_id, m.cognito_sub, m.email, m.display_name, m.role, m.title, m.is_active,
              c.name AS company_name, c.currency, c.reporting_timezone
       FROM company_members m
       JOIN companies c ON c.id = m.company_id
       WHERE ((m.cognito_sub <> '' AND m.cognito_sub = $1) OR (m.email <> '' AND LOWER(m.email) = LOWER($2)))
         AND m.is_active = TRUE
       ORDER BY m.created_at ASC
       LIMIT 1`,
      [claims.sub, claims.email]
    );
  }

  if (memberResult.rows.length === 0) {
    throw new HttpError(
      403,
      'Authenticated user does not have an active company membership.',
      'FORBIDDEN_NO_MEMBERSHIP'
    );
  }

  const member = memberResult.rows[0];

  // Fetch explicit department & client assignments for scoping
  const assignRes = await db.query(
    `SELECT department_id, client_id
     FROM member_assignments
     WHERE member_id = $1 AND company_id = $2`,
    [member.id, member.company_id]
  );

  const assignedDepartmentIds = assignRes.rows.map((r) => r.department_id);
  const assignedClientIds = [...new Set(assignRes.rows.map((r) => r.client_id).filter(Boolean))];

  return {
    memberId: member.id,
    sub: member.cognito_sub,
    email: member.email,
    name: member.display_name,
    title: member.title || '',
    companyId: member.company_id,
    role: member.role, // 'owner' | 'cfo' | 'client'
    companyName: member.company_name,
    currency: member.currency,
    assignedDepartmentIds,
    assignedClientIds,
    authMode: authSource,
  };
}

export function requireRole(auth, allowedRoles = []) {
  if (!auth || !allowedRoles.includes(auth.role)) {
    throw new HttpError(
      403,
      `Access denied. Required role: ${allowedRoles.join(' or ')}.`,
      'FORBIDDEN_ROLE'
    );
  }
}

export function isClientRole(auth) {
  return auth?.role === 'client';
}
