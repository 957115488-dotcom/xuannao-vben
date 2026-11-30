export const customerCategories: Record<string, { title: string; filters: Record<string, string> }> = {
  all: { title: '全部客户', filters: {} },
  prospects: { title: '意向客户', filters: { customerPhase: '潜在客户' } },
  won: { title: '成交客户', filters: { customerPhase: '合作客户' } },
  partners: { title: '战略伙伴', filters: { customerLevel: '战略客户' } },
};

export function customerCategory(value: unknown) {
  return customerCategories[typeof value === 'string' ? value : ''] ?? customerCategories.all!;
}

// Category constraints apply to both pagination and export and survive Query/Reset.
export function customerCategoryFilters(value: unknown, filters: Record<string, string>) {
  return { ...filters, ...customerCategory(value).filters };
}
