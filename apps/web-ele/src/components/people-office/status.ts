export function peopleOfficeStatusType(status?: string) {
  if (['rejected', 'failed', 'error', 'effective_failed', 'expired', 'inactive'].includes(status || '')) return 'danger';
  if (['pending', 'submitted', 'review', 'reviewing', 'partial', 'repairing', 'scheduled', 'probation'].includes(status || '')) return 'warning';
  if (['processing', 'in_use', 'paying'].includes(status || '')) return 'primary';
  if (['active', 'approved', 'completed', 'published', 'paid', 'checked_out', 'effective', 'hired'].includes(status || '')) return 'success';
  return 'info';
}
