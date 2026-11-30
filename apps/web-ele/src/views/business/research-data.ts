import { businessApi, type BusinessRow } from '#/api/business';
export async function allResearchRows(
  key: string,
  params: Record<string, unknown> = {},
) {
  const rows: BusinessRow[] = [];
  let page = 1,
    total = 0;
  do {
    const result = await businessApi.list(key, { ...params, page, size: 100 });
    rows.push(...result.items);
    total = result.total;
    page++;
    if (!result.items.length) break;
  } while (rows.length < total);
  return rows;
}
