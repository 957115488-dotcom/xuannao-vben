import type { HrRow } from '#/api/hr';

// Older running servers return grouped contracts; accept both response shapes.
export function attachmentTableRows(records: HrRow[]): HrRow[] {
  const seen = new Set<string>();
  return records.flatMap((record) => {
    if (record._rowKey && (record._attachments?.length || 0) <= 1) return [record];
    const attachments = (record._attachments || []).filter((attachment) => {
      if (attachment.contractId && attachment.contractId !== record.id) return false;
      if (seen.has(attachment.id)) return false;
      seen.add(attachment.id);
      return true;
    });
    const result: HrRow[] = attachments.map((attachment) => ({
      ...record,
      _rowKey: `${record.id}:${attachment.id}`,
      _attachments: [attachment],
      attachmentName: attachment.name,
      attachmentCategory: attachment.category,
      uploadedAt: attachment.uploadedAt,
      ...(attachment.category === 'contract' ? {} : {
        name: attachment.name,
        contractNo: '', contractType: '', startDate: '', endDate: '', remindAt: '', status: '',
      }),
    }));
    if (!attachments.some((attachment) => attachment.category === 'contract' || attachment.contractId === record.id)) {
      result.unshift({ ...record, _rowKey: record.id, _attachments: [] });
    }
    return result;
  });
}
