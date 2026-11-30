const coreFields = new Set(['name', 'deptId', 'employeeNo', 'position', 'joinDate', 'status']);
const personalFields = new Set(['phone', 'gender', 'birthDate', 'idNumber', 'education', 'emergencyContact', 'emergencyContactPhone']);

/** Existing incomplete profiles remain maintainable without weakening new-hire validation. */
export function employeeFieldRequired(field: string, existing: Record<string, unknown> | null) {
  if (coreFields.has(field)) return true;
  if (field === 'gradeId') return existing === null;
  return personalFields.has(field) && (existing === null || String(existing[field] ?? '').trim() !== '');
}
