export function productPortfolioStatusType(status?: string) {
  if (status === 'archived') return 'success';
  if (status === 'active') return 'primary';
  if (status === 'review' || status === 'inactive') return 'warning';
  if (status === 'cancelled') return 'danger';
  return 'info';
}
