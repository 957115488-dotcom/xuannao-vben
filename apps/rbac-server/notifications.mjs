import { stableId } from './snowflake.mjs';
import { attachmentData } from './material-files.mjs';
import { noticeMaterialMetadata } from './notice-materials.mjs';
import { deliverOfficeReminders } from './office-notifications.mjs';
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};

// Durable per-recipient keys make polling, restarts and cleared notices idempotent.
export function deliverTrainingExamNotices(store, now = Date.now()) {
  const state = store.load();
  const known = new Set(
    state.hr_records
      .filter((r) => r.type === 'user_notification')
      .map((r) => r.id),
  );
  const notices = [];
  for (const exam of state.hr_records.filter(
    (r) => r.type === 'training_exam' && r.status === 'published',
  )) {
    const training = state.hr_records.find(
      (r) =>
        r.id === exam.trainingId &&
        r.type === 'oa_training' &&
        r.tenantId === exam.tenantId,
    );
    if (
      !training ||
      training.assessmentType !== 'exam' ||
      !(Date.parse(training.endAt) <= now) ||
      Date.parse(exam.endAt) <= now
    )
      continue;
    for (const target of exam.targets || []) {
      const id = stableId(store, `training-exam-notice:${exam.id}:${target.userId}`);
      if (known.has(id)) continue;
      const user = state.users.find(
        (u) =>
          u.id === target.userId && u.tenantId === exam.tenantId && u.enabled,
      );
      const employee = state.employees.find(
        (e) =>
          e.id === target.employeeId &&
          e.tenantId === exam.tenantId &&
          e.ownerId === target.userId &&
          e.status !== 'left',
      );
      if (
        !user ||
        !employee ||
        state.hr_records.some(
          (r) =>
            r.type === 'training_attempt' &&
            r.examId === exam.id &&
            r.ownerId === user.id &&
            r.status === 'submitted',
        )
      )
        continue;
      notices.push({
        id,
        type: 'user_notification',
        tenantId: exam.tenantId,
        ownerId: user.id,
        title: '培训已结束，请及时参加考试',
        message: `《${training.name}》已结束，请在考试开放时间内完成《${exam.paperName}》。`,
        examId: exam.id,
        startAt: exam.startAt,
        endAt: exam.endAt,
        createdAt: new Date(now).toISOString(),
        isRead: false,
        dismissed: false,
        link: '/oa/my-training-exams',
        query: { examId: exam.id },
      });
      known.add(id);
    }
  }
  if (notices.length)
    store.transaction(() => {
      for (const notice of notices) store.put('hr_records', notice);
    });
  return notices.length;
}

export function handleNotifications({
  path,
  method,
  body,
  actor,
  store,
  send,
}) {
  if (!path.startsWith('/api/notifications')) return false;
  const ack=/^\/api\/notifications\/([^/]+)\/acknowledge$/.exec(path);
  if(ack&&method==='POST') {
    if(Object.keys(body).length)fail(400,'签收不接受额外参数');
    let result;
    store.transaction(()=>{
      const row=store.load().hr_records.find(r=>r.id===decodeURIComponent(ack[1])&&r.type==='user_notification'&&r.tenantId===actor.tenantId&&r.ownerId===actor.id);
      if(!row?.acknowledgementRequired)fail(404,'待签收通知不存在');
      if(!row.readAt)fail(409,'请先打开阅读通知');
      result={...row,acknowledgedAt:row.acknowledgedAt||new Date().toISOString(),isRead:true};store.put('hr_records',result);
      store.audit(actor,'签收制度通知',row.id,row.documentEdition||'');
    });
    send({acknowledgedAt:result.acknowledgedAt});return true;
  }
  const detailMatch = /^\/api\/notifications\/([^/]+)(?:\/attachments\/([^/]+))?$/.exec(path);
  if (detailMatch && method === 'GET') {
    const state = store.load();
    const notice = state.hr_records.find(r => r.id === decodeURIComponent(detailMatch[1]) && r.type === 'user_notification' && r.tenantId === actor.tenantId && r.ownerId === actor.id);
    if (!notice?.noticeId) fail(404, '通知不存在');
    const files = state.attachments.filter(a => a.noticeId === notice.noticeId && a.tenantId === actor.tenantId);
    if (detailMatch[2]) {
      const file = files.find(a => a.id === detailMatch[2]);
      if (!file) fail(404, '附件不存在');
      send({ ...noticeMaterialMetadata(file), data: attachmentData(file) });
    } else send({ id: notice.id, title: notice.title, message: notice.message, attachments: files.map(noticeMaterialMetadata), acknowledgementRequired:!!notice.acknowledgementRequired, acknowledgedAt:notice.acknowledgedAt||'',documentEdition:notice.documentEdition||'' });
    return true;
  }
  if (path === '/api/notifications' && method === 'GET') {
    deliverTrainingExamNotices(store);
    deliverOfficeReminders(store);
    const items = store
      .load()
      .hr_records.filter(
        (r) =>
          r.type === 'user_notification' &&
          r.tenantId === actor.tenantId &&
          r.ownerId === actor.id &&
          !r.dismissed,
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(
        ({
          id,
          title,
          message,
          isRead,
          createdAt,
          link,
          query,
          startAt,
          endAt,
          noticeId,
        }) => ({
          id,
          title,
          message,
          isRead,
          createdAt,
          link,
          query,
          startAt,
          endAt,
          noticeId,
        }),
      );
    send({ items });
    return true;
  }
  if (path === '/api/notifications' && method === 'PUT') {
    if (!['read', 'remove', 'read-all', 'clear'].includes(body.operation))
      fail(400, '通知操作无效');
    const own = store
      .load()
      .hr_records.filter(
        (r) =>
          r.type === 'user_notification' &&
          r.tenantId === actor.tenantId &&
          r.ownerId === actor.id,
      );
    const selected = ['clear', 'read-all'].includes(body.operation)
      ? own
      : own.filter((r) => r.id === body.id);
    if (!selected.length && !['clear', 'read-all'].includes(body.operation))
      fail(404, '通知不存在');
    if(body.operation==='remove'&&selected.some(r=>r.acknowledgementRequired&&!r.acknowledgedAt))fail(409,'请先阅读并签收此制度通知');
    store.transaction(() => {
      for (const row of selected)
        store.put('hr_records', {
          ...row,
          isRead: true,
          readAt: row.readAt || new Date().toISOString(),
          dismissed:
            row.dismissed || (['clear', 'remove'].includes(body.operation) && (!row.acknowledgementRequired || !!row.acknowledgedAt)),
        });
    });
    send(true);
    return true;
  }
  fail(405, '不支持的通知操作');
}
