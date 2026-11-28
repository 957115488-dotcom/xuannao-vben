export function effectiveContractStatus(record, today) {
  if (!record.endDate) return record.status || '';
  if (record.endDate < today) return 'expired';
  if (record.remindAt && record.remindAt <= today) return 'expiring';
  return 'active';
}

// Expand only already-authorized records; paginate after expansion.
export function contractAttachmentRows(records) {
  const seen = new Set();
  return records.flatMap((record) => {
    const attachments = (record._attachments || []).filter((attachment) => {
      if (attachment.contractId && attachment.contractId !== record.id) return false;
      if (seen.has(attachment.id)) return false;
      seen.add(attachment.id);
      return true;
    });
    const rows = attachments.map((attachment) => ({
      ...record,
      _rowKey: `${record.id}:${attachment.id}`,
      _attachments: [attachment],
      attachmentName: attachment.name,
      attachmentCategory: attachment.category,
      uploadedAt: attachment.uploadedAt,
      ...(attachment.category !== 'contract' ? {
        name: attachment.name,
        contractNo: '', contractType: '', startDate: '', endDate: '', remindAt: '',
        status: '',
      } : {}),
    }));
    if (!attachments.some((attachment) => attachment.category === 'contract' || attachment.contractId === record.id)) {
      rows.unshift({ ...record, _rowKey: record.id, _attachments: [] });
    }
    return rows;
  });
}
