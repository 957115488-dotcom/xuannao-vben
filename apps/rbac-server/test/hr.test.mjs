import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../store.mjs';
import { migrateOa, OA_TYPES } from '../oa-model.mjs';
import { handleOa } from '../oa.mjs';
import { HR_FIELDS } from '../hr-model.mjs';

test('HR modules are migrated with scoped permissions', () => {
  const store = openStore(':memory:');
  migrateOa(store);
  const state = store.load();
  const root = state.users.find((user) => user.username === 'vben');
  const manager = state.users.find((user) => user.username === 'admin');
  const staff = state.users.find((user) => user.username === 'jack');
  assert.ok(manager && staff);

  for (const type of Object.keys(HR_FIELDS)) assert.ok(OA_TYPES.includes(type));
  assert.ok(state.hr_records.some((row) => row.type === 'oa_recruitment'));
  assert.ok(state.hr_records.some((row) => row.type === 'oa_job_grade'));
  assert.ok(
    state.hr_records.some(
      (row) => row.type === 'oa_contract' && row.employeeId,
    ),
  );

  const managerRole = state.roles.find((role) => role.id === 'manager');
  const staffRole = state.roles.find((role) => role.id === 'staff');
  assert.ok(managerRole.policies.oa_job_grade.actions.includes('create'));
  assert.ok(managerRole.policies.oa_recruitment.actions.includes('create'));
  assert.ok(!staffRole.policies.oa_payroll.actions.includes('create'));
  assert.ok(staffRole.policies.oa_self_service.actions.includes('create'));
  assert.equal(staffRole.policies.oa_report.actions.join(','), 'read,export');
  store.close();
});

test('job grade module is added to existing HR migrations', () => {
  const store = openStore(':memory:');
  migrateOa(store);
  const state = store.load();
  for (const role of state.roles) {
    const { oa_job_grade, ...policies } = role.policies;
    store.put('roles', { ...role, policies });
  }
  const sample = state.hr_records.find((row) => row.type === 'oa_job_grade');
  store.remove('hr_records', sample.id);
  migrateOa(store);
  const migrated = store.load();
  const manager = migrated.roles.find((role) => role.id === 'manager');
  assert.ok(manager.policies.oa_job_grade.actions.includes('create'));
  assert.equal(manager.policies.oa_job_grade.fields.deptId.write, true);
  assert.ok(migrated.hr_records.some((row) => row.type === 'oa_job_grade'));
  store.close();
});

test('job grades cover every active employee position', () => {
  const store = openStore(':memory:');
  migrateOa(store);
  const state = store.load();
  for (const employee of state.employees) {
    store.put('employees', {
      ...employee,
      position: employee.id.endsWith('u-jack') ? '销售专员' : '测试工程师',
    });
  }
  store.db.prepare('DELETE FROM module_migrations WHERE id=?').run('hr-v6');
  migrateOa(store);
  const migrated = store.load();
  const grades = migrated.hr_records.filter((row) => row.type === 'oa_job_grade');
  for (const employee of migrated.employees) {
    if (employee.status === 'left' || !employee.position) continue;
    const count = grades.filter(
      (row) => row.deptId === employee.deptId && row.name === employee.position,
    ).length;
    assert.ok(count >= 3, `${employee.position} has ${count} grades`);
  }
  store.close();
});

test('job grade categories are normalized to management or technical', () => {
  const store = openStore(':memory:');
  migrateOa(store);
  const grades = store.load().hr_records.filter((row) => row.type === 'oa_job_grade');
  const managementGrade = grades.find((row) => String(row.code).startsWith('M'));
  const technicalGrade = grades.find((row) => String(row.code).startsWith('P'));
  assert.ok(managementGrade && technicalGrade);
  store.put('hr_records', { ...managementGrade, category: '管理' });
  store.put('hr_records', { ...technicalGrade, category: '专业技术' });
  store.db.prepare('DELETE FROM module_migrations WHERE id=?').run('hr-v8');
  migrateOa(store);
  const migrated = store.load().hr_records.filter((row) => row.type === 'oa_job_grade');
  assert.ok(migrated.every((row) => row.category === '管理岗' || row.category === '技术岗'));
  store.close();
});

test('job grade position creation generates three default grades', () => {
  const store = openStore(':memory:');
  migrateOa(store);
  const state = store.load();
  const root = state.users.find((user) => user.username === 'vben');
  const department = state.hr_records.find(
    (row) => row.type === 'oa_organization' && row.status !== 'inactive',
  );
  assert.ok(root && department);

  const invoke = (path, method, body) => {
    let payload;
    try {
      const handled = handleOa({
        path,
        method,
        body,
        url: new URL(`http://localhost${path}`),
        state: store.load(),
        actor: root,
        store,
        send: (data) => {
          payload = data;
        },
      });
      return { handled, payload };
    } catch (error) {
      return { handled: false, error };
    }
  };

  const created = invoke('/api/oa/hr/job-grade/position', 'POST', {
    deptId: department.name,
    name: '测试技术岗',
    category: '技术岗',
  });
  assert.ok(created.handled, String(created.error));
  assert.equal(created.payload.grades.length, 3);
  const grades = store
    .load()
    .hr_records.filter(
      (row) => row.type === 'oa_job_grade' && row.name === '测试技术岗',
    );
  assert.deepEqual(
    grades.map((grade) => grade.code).sort(),
    ['P3', 'P4', 'P5'],
  );
  assert.ok(grades.every((grade) => grade.category === '技术岗'));

  const duplicate = invoke('/api/oa/hr/job-grade/position', 'POST', {
    deptId: department.name,
    name: '测试技术岗',
    category: '技术岗',
  });
  assert.equal(duplicate.error?.status, 409);
  store.close();
});

test('HR list, create and field permissions work without HTTP', () => {
  const store = openStore(':memory:');
  migrateOa(store);
  const state = store.load();
  const root = state.users.find((user) => user.username === 'vben');
  const manager = state.users.find((user) => user.username === 'admin');
  const staff = state.users.find((user) => user.username === 'jack');

  const invoke = (actor, path, method, body) => {
    let payload;
    try {
      const handled = handleOa({
        path: new URL(`http://localhost${path}`).pathname,
        method,
        body,
        url: new URL(`http://localhost${path}`),
        state: store.load(),
        actor,
        store,
        send: (data) => {
          payload = data;
        },
      });
      return { handled, payload };
    } catch (error) {
      return { handled: false, error };
    }
  };

  const listed = invoke(manager, '/api/oa/hr/recruitment', 'GET');
  assert.ok(listed.handled);
  assert.equal(listed.payload.total, 1);

  const grades = invoke(root, '/api/oa/hr/job-grade', 'GET');
  assert.ok(grades.handled);
  const gradeGroups = new Map();
  for (const row of grades.payload.items)
    gradeGroups.set(row.name, (gradeGroups.get(row.name) || 0) + 1);
  assert.equal(grades.payload.total, 20);
  assert.ok([...gradeGroups.values()].every((count) => count >= 3 && count <= 4));

  const createdGrade = invoke(manager, '/api/oa/hr/job-grade', 'POST', {
    name: '高级工程师',
    deptId: 'sales',
    code: 'P7',
    category: '技术岗',
    salaryBand: '35K-60K',
    requirements: '负责跨团队架构设计与关键问题攻关。',
    status: 'active',
  });
  assert.ok(createdGrade.handled, String(createdGrade.error));

  const created = invoke(manager, '/api/oa/hr/recruitment', 'POST', {
    name: '李雷',
    deptId: 'sales-east',
    position: '后端工程师',
    phone: '13800000001',
    email: 'lilei@example.com',
    source: '内推',
    stage: 'open',
    scheduledAt: '2026-12-02T10:00:00+08:00',
    interviewer: '张三',
    feedback: '',
  });
  assert.ok(created.handled, String(created.error));
  const id = created.payload.id;

  const denied = invoke(staff, '/api/oa/hr/payroll', 'POST', {
    name: 'Jack',
    period: '2026-11',
    baseSalary: 12000,
    netPay: 11000,
  });
  assert.equal(denied.error.status, 403);

  const selfService = invoke(staff, '/api/oa/hr/self-service', 'POST', {
    name: '申请在职证明',
    requestType: '在职证明',
    content: '请开具在职证明',
    submittedAt: '2026-11-25T09:00:00+08:00',
    handler: '',
    status: 'pending',
  });
  assert.ok(selfService.handled, String(selfService.error));

  const report = invoke(staff, '/api/oa/hr/report', 'POST', {
    name: '在职人数',
    metric: '在职人数',
    value: 4,
    period: '2026-11',
  });
  assert.equal(report.error.status, 403);

  const skippedStage = invoke(manager, `/api/oa/hr/recruitment/${id}`, 'PUT', {
    stage: 'offered',
    interviewer: '张三',
    feedback: '尝试跳过面试',
  });
  assert.equal(skippedStage.error.status, 400);

  const updated = invoke(manager, `/api/oa/hr/recruitment/${id}`, 'PUT', {
    deptId: 'sales-east',
    stage: 'interviewing',
    scheduledAt: '2026-12-05T10:00:00+08:00',
    interviewer: '张三',
    feedback: '技术面通过',
  });
  assert.ok(updated.handled, String(updated.error));

  const regressedStage = invoke(manager, `/api/oa/hr/recruitment/${id}`, 'PUT', {
    stage: 'open',
  });
  assert.equal(regressedStage.error.status, 400);

  const offered = invoke(manager, `/api/oa/hr/recruitment/${id}`, 'PUT', {
    stage: 'offered',
    interviewer: '张三',
    feedback: '面试通过，待确认入职',
  });
  assert.ok(offered.handled, String(offered.error));

  const editedWithoutOptionalFields = invoke(
    manager,
    `/api/oa/hr/recruitment/${id}`,
    'PUT',
    { stage: 'offered', interviewer: '', feedback: '补充面试结论' },
  );
  assert.ok(editedWithoutOptionalFields.handled, String(editedWithoutOptionalFields.error));

  const directHired = invoke(manager, `/api/oa/hr/recruitment/${id}`, 'PUT', {
    stage: 'hired',
  });
  assert.equal(directHired.error.status, 400);

  const invalidAttachment = invoke(
    root,
    `/api/oa/hr/recruitment/${id}/onboard`,
    'POST',
    {
      employeeNo: 'EMP9001',
      attachments: [
        {
          category: 'contract',
          name: 'forged.pdf',
          mimeType: 'application/pdf',
          size: 8,
          data: Buffer.from('not-pdf').toString('base64'),
        },
      ],
    },
  );
  assert.equal(invalidAttachment.error.status, 400);
  assert.equal(invalidAttachment.error.message, '入职资料内容与格式不匹配');

  const missingContractMetadata = invoke(
    root,
    `/api/oa/hr/recruitment/${id}/onboard`,
    'POST',
    {
      employeeNo: 'EMP9001',
      attachments: [
        {
          category: 'contract',
          name: '劳动合同.pdf',
          mimeType: 'application/pdf',
          size: 9,
          data: Buffer.from('%PDF-1.4\n').toString('base64'),
        },
      ],
    },
  );
  assert.equal(missingContractMetadata.error.status, 400);
  assert.equal(missingContractMetadata.error.message, '合同编号格式无效');

  const invalidIdPhoto = invoke(
    root,
    `/api/oa/hr/recruitment/${id}/onboard`,
    'POST',
    {
      attachments: [
        {
          category: 'idPhoto',
          name: '证件照.pdf',
          mimeType: 'application/pdf',
          size: 9,
          data: Buffer.from('%PDF-1.4\n').toString('base64'),
        },
      ],
    },
  );
  assert.equal(invalidIdPhoto.error.status, 400);
  assert.equal(invalidIdPhoto.error.message, '证件照仅支持 JPG、PNG 或 WEBP 图片');

  const onboardingPayload = {
    employeeNo: ' emp9001 ',
    position: '后端工程师',
    joinDate: '2026-12-10',
    status: 'probation',
    phone: '13800000001',
    email: 'lilei@example.com',
    gender: 'male',
    birthDate: '1996-05-20',
    idNumber: '310101199605200011',
    education: 'bachelor',
    residence: '上海市徐汇区示例路 100 号',
    bankCard: '6222020000000000000',
    emergencyContact: '李母',
    emergencyContactPhone: '13900000001',
    notes: '入职材料齐全',
    contractNo: 'HT-2026-9001',
    contractType: '劳动合同',
    contractStartDate: '2026-12-10',
    contractEndDate: '2029-12-09',
    contractRemindAt: '2029-11-09',
    attachments: [
      {
        category: 'contract',
        name: '劳动合同.pdf',
        mimeType: 'application/pdf',
        size: 9,
        data: Buffer.from('%PDF-1.4\n').toString('base64'),
      },
      {
        category: 'idPhoto',
        name: '证件照.png',
        mimeType: 'image/png',
        size: 8,
        data: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64'),
      },
    ],
  };
  const contractFile = onboardingPayload.attachments[0];
  contractFile.contract = Object.fromEntries(
    Object.entries(onboardingPayload).filter(([key]) => key.startsWith('contract')),
  );
  onboardingPayload.attachments.push({
    ...contractFile,
    name: '保密协议.pdf',
    contract: { ...contractFile.contract, contractNo: 'HT-2026-9003', contractType: '保密协议' },
  });
  const submit = (payload) => invoke(root, `/api/oa/hr/recruitment/${id}/onboard`, 'POST', payload);
  const before = store.load();
  const duplicate = structuredClone(onboardingPayload);
  duplicate.attachments[2].contract.contractNo = contractFile.contract.contractNo;
  assert.equal(submit(duplicate).error.status, 409);
  const missing = structuredClone(onboardingPayload);
  delete missing.attachments[2].contract.contractNo;
  assert.equal(submit(missing).error.status, 400);
  const invalidDates = structuredClone(onboardingPayload);
  invalidDates.attachments[2].contract.contractEndDate = '2020-01-01';
  assert.equal(submit(invalidDates).error.status, 400);
  const ambiguous = structuredClone(onboardingPayload);
  delete ambiguous.attachments[2].contract;
  assert.equal(submit(ambiguous).error.status, 400);
  assert.equal(store.load().employees.length, before.employees.length);
  assert.equal(store.load().hr_records.length, before.hr_records.length);
  assert.equal(store.load().attachments.length, before.attachments.length);
  const onboarded = submit(onboardingPayload);
  assert.ok(onboarded.handled, String(onboarded.error));
  const storedRecruitment = store.load().hr_records.find((row) => row.id === id);
  assert.equal(storedRecruitment?.deptId, 'sales-east');
  assert.equal(storedRecruitment?.stage, 'hired');
  assert.equal(storedRecruitment?.employeeId, onboarded.payload.id);
  const storedEmployee = store.load().employees.find(
    (employee) => employee.id === onboarded.payload.id,
  );
  const storedUser = store.load().users.find(
    (user) => user.username === 'xnemp9001',
  );
  assert.equal(storedEmployee?.name, '李雷');
  assert.equal(storedEmployee?.employeeNo, 'EMP9001');
  assert.equal(storedEmployee?.deptId, 'sales-east');
  assert.equal(storedEmployee?.position, '后端工程师');
  assert.equal(storedEmployee?.status, 'probation');
  assert.ok(storedUser);
  assert.equal(storedUser?.realName, '李雷');
  assert.equal(storedUser?.roleIds.join(','), 'staff');
  assert.equal(storedEmployee?.ownerId, storedUser?.id);
  assert.equal(onboarded.payload.username, 'xnemp9001');
  assert.equal(onboarded.payload.initialPassword, '12345678');
  assert.notEqual(storedUser?.passwordHash, onboarded.payload.initialPassword);
  const storedAttachments = store.load().attachments.filter(
    (attachment) => attachment.employeeId === onboarded.payload.id,
  );
  assert.equal(storedAttachments.length, 3);
  assert.equal(storedAttachments[0]?.category, 'contract');
  assert.equal(storedAttachments[0]?.name, '劳动合同.pdf');
  assert.equal(storedAttachments[0]?.contractId, onboarded.payload.contractId);
  assert.equal(storedAttachments[1]?.contractId, '');
  assert.equal(onboarded.payload.attachments?.length, 3);
  assert.ok(onboarded.payload.contractId);
  assert.equal(onboarded.payload.contractIds.length, 2);
  assert.notEqual(storedAttachments[2].contractId, storedAttachments[0].contractId);
  const secondContract = store.load().hr_records.find((row) => row.id === storedAttachments[2].contractId);
  assert.equal(secondContract.contractNo, 'HT-2026-9003');
  assert.equal(secondContract.contractType, '保密协议');
  assert.equal(secondContract.employeeId, onboarded.payload.id);
  const storedContract = store.load().hr_records.find(
    (row) => row.id === onboarded.payload.contractId,
  );
  assert.equal(storedContract?.employeeId, onboarded.payload.id);
  assert.equal(storedContract?.contractNo, 'HT-2026-9001');
  assert.equal(storedContract?.contractType, '劳动合同');
  assert.equal(storedContract?.startDate, '2026-12-10');
  assert.equal(storedContract?.endDate, '2029-12-09');

  const attachmentList = invoke(
    root,
    `/api/oa/employees/${onboarded.payload.id}/attachments`,
    'GET',
  );
  assert.ok(attachmentList.handled, String(attachmentList.error));
  assert.equal(attachmentList.payload.length, 3);
  const contractList = invoke(root, '/api/oa/hr/contract', 'GET');
  assert.ok(contractList.handled, String(contractList.error));
  const contractRow = contractList.payload.items.find(
    (row) => row.id === onboarded.payload.contractId,
  );
  assert.equal(contractRow?.employeeId, onboarded.payload.id);
  assert.equal(contractRow?._attachments?.length, 1);
  assert.equal(
    contractRow?._attachments?.filter((attachment) => attachment.category === 'contract').length,
    1,
  );
  assert.equal(
    contractRow?._attachments?.some((attachment) => attachment.name === '证件照.png'),
    false,
  );

  const employeeFiles = contractList.payload.items.filter((row) => row.employeeId === onboarded.payload.id);
  assert.equal(employeeFiles.length, 3);
  assert.equal(new Set(employeeFiles.map((row) => row._rowKey)).size, 3);
  const secondFileRow = employeeFiles.find((row) => row.id === secondContract.id);
  assert.equal(secondFileRow.startDate, secondContract.startDate);
  assert.equal(secondFileRow.endDate, secondContract.endDate);
  assert.equal(secondFileRow._attachments[0].id, storedAttachments[2].id);
  const photoRow = employeeFiles.find((row) => row.attachmentCategory === 'idPhoto');
  assert.equal(photoRow.startDate, '');
  assert.equal(photoRow.endDate, '');
  const fileSearch = invoke(root, `/api/oa/hr/contract?q=${encodeURIComponent(storedAttachments[2].name)}`, 'GET');
  assert.equal(fileSearch.payload.total, 1);
  assert.equal(fileSearch.payload.items[0]._attachments[0].id, storedAttachments[2].id);
  const exportedFiles = invoke(root, '/api/oa/hr/contract/export', 'GET');
  assert.equal(exportedFiles.payload.filter((row) => row.employeeId === onboarded.payload.id).length, 3);

  const manualContractWithoutFile = invoke(root, '/api/oa/hr/contract', 'POST', {
    name: '张三的劳动合同',
    employeeId: onboarded.payload.id,
    contractNo: 'HT-2026-9002',
    contractType: '劳动合同',
    startDate: '2026-12-10',
    endDate: '2029-12-09',
  });
  assert.equal(manualContractWithoutFile.error.status, 400);
  assert.equal(manualContractWithoutFile.error.message, '请上传合同附件');

  const manualContract = invoke(root, '/api/oa/hr/contract', 'POST', {
    name: '张三的劳动合同',
    employeeId: onboarded.payload.id,
    contractNo: 'HT-2026-9002',
    contractType: '劳动合同',
    startDate: '2026-12-10',
    endDate: '2029-12-09',
    remindAt: '2029-11-09',
    status: 'active',
    attachments: [
      {
        category: 'contract',
        name: 'manual-contract.pdf',
        mimeType: 'application/pdf',
        size: 9,
        data: Buffer.from('%PDF-1.4\n').toString('base64'),
      },
    ],
  });
  assert.ok(manualContract.handled, String(manualContract.error));
  const manualAttachment = store.load().attachments.find(
    (attachment) => attachment.contractId === manualContract.payload.id,
  );
  assert.equal(manualAttachment?.employeeId, onboarded.payload.id);
  assert.equal(manualAttachment?.name, 'manual-contract.pdf');
  const fileInput = {
    category: 'contract', name: 'another.pdf', mimeType: 'application/pdf',
    size: 9, data: Buffer.from('%PDF-1.4\n').toString('base64'),
  };
  const beforeRejectedFiles = store.load().attachments.length;
  const multipleFiles = invoke(root, '/api/oa/hr/contract', 'POST', {
    name: '多文件合同', employeeId: onboarded.payload.id,
    contractNo: 'HT-MULTI', contractType: '劳动合同',
    startDate: '2026-12-10', endDate: '2029-12-09',
    attachments: [fileInput, { ...fileInput, name: 'second.pdf' }],
  });
  assert.equal(multipleFiles.error?.status, 400);
  const appendContract = invoke(root, `/api/oa/hr/contract/${manualContract.payload.id}`, 'PUT', {
    attachments: [fileInput],
  });
  assert.equal(appendContract.error?.status, 400);
  assert.equal(store.load().attachments.length, beforeRejectedFiles);
  const downloaded = invoke(
    root,
    `/api/oa/employees/${onboarded.payload.id}/attachments/${storedAttachments[0]?.id}`,
    'GET',
  );
  assert.ok(downloaded.handled, String(downloaded.error));
  assert.equal(downloaded.payload.name, '劳动合同.pdf');
  assert.equal(downloaded.payload.data, storedAttachments[0]?.data);

  const duplicateOnboard = invoke(
    root,
    `/api/oa/hr/recruitment/${id}/onboard`,
    'POST',
    { employeeNo: 'EMP9002' },
  );
  assert.equal(duplicateOnboard.error.status, 409);

  const locked = invoke(manager, `/api/oa/hr/recruitment/${id}`, 'PUT', {
    feedback: '尝试修改已录用记录',
  });
  assert.equal(locked.error.status, 409);

  const updatedGrade = invoke(manager, `/api/oa/hr/job-grade/${createdGrade.payload.id}`, 'PUT', {
    salaryBand: '36K-62K',
  });
  assert.ok(updatedGrade.handled, String(updatedGrade.error));
  const backendGrade = invoke(manager, '/api/oa/hr/job-grade', 'GET');
  const backendPosition = backendGrade.payload.items.find(
    (row) => row.name === '高级工程师' && row.deptId === 'sales',
  );
  assert.ok(backendPosition);

  const context = invoke(manager, '/api/oa/context', 'GET');
  assert.ok(context.handled);
  assert.ok(context.payload.create.oa_recruitment.allowed);
  assert.ok(!context.payload.create.oa_report.allowed);
  store.close();
});

test('recruitment samples cover common workflow situations', () => {
  const store = openStore(':memory:');
  migrateOa(store);
  const samples = store
    .load()
    .hr_records.filter((row) => row.id.startsWith('hr-oa_recruitment-sample-'));
  assert.equal(samples.length, 10);
  assert.deepEqual(
    [...new Set(samples.map((row) => row.stage))].sort(),
    ['hired', 'interviewing', 'offered', 'open', 'rejected'],
  );
  for (const stage of ['open', 'interviewing', 'offered', 'hired', 'rejected'])
    assert.equal(samples.filter((row) => row.stage === stage).length, 2);
  assert.ok(samples.every((row) => row.name && row.position && row.phone));
  assert.ok(samples.some((row) => !row.scheduledAt));
  assert.ok(samples.some((row) => row.feedback));
  assert.equal(new Set(samples.map((row) => row.source)).size, 6);
  store.close();
});
