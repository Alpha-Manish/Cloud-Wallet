/**
 * Audit logging helper — must be called inside the same DB transaction
 * as the mutating financial or configuration write.
 */
export async function writeAuditLog(tx, {
  companyId,
  actor,
  action,
  recordType,
  recordId,
  description,
  metadata = {},
}) {
  await tx.query(
    `INSERT INTO audit_logs (
       company_id, actor_sub, actor_name, actor_email,
       action, record_type, record_id, description, metadata
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
    [
      companyId,
      actor.sub,
      actor.name || actor.email || actor.sub,
      actor.email || '',
      action,
      recordType,
      String(recordId),
      description,
      JSON.stringify(metadata),
    ]
  );
}
