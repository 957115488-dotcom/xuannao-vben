import { DATASETS } from './assistant-data.mjs';
import { BUSINESS_MODULES } from './business-model.mjs';
import { HR_FIELDS, HR_MODULES, HR_EDITABLE } from './hr-model.mjs';
import { OA_FIELDS, employeeEditable } from './oa-model.mjs';
import { FINANCE_DEFINITIONS } from './finance-model.mjs';
import resourceFields from '../web-ele/src/api/resource-fields.json' with { type: 'json' };
const fields = (labels, required = []) =>
  Object.entries(labels).map(([key, label]) => ({
    key,
    label,
    required: required.includes(key),
  }));
const system = {
  users: fields(
    {
      username: '登录名',
      realName: '姓名',
      deptId: '部门ID',
      roleIds: '角色ID数组',
      enabled: '是否启用',
    },
    ['username', 'realName', 'deptId', 'roleIds', 'enabled'],
  ),
  depts: fields({ name: '部门名称', parentId: '上级部门ID' }, [
    'name',
    'parentId',
  ]),
  roles: fields(
    {
      name: '角色名',
      description: '说明',
      enabled: '启用',
      policies:
        '按模块的权限策略；修改时仅提交要改的模块/字段，省略项保留。需先用policyType读取该模块真实权限表单。',
    },
    ['name', 'enabled', 'policies'],
  ),
  grants: fields(
    {
      resourceId: '资源ID',
      subjectType: 'user或role',
      subjectId: '被授权主体ID',
      actions: '动作数组',
      fields: '字段权限对象',
      enabled: '启用',
      expiresAt: '到期时间',
    },
    ['resourceId', 'subjectType', 'subjectId', 'actions', 'fields', 'enabled'],
  ),
};
export const OPERATION_CATALOG = DATASETS.map((d) => {
  const item = { ...d, operations: [], form: [], context: null };
  const key = d.key.split('.').slice(1).join('.');
  if (d.family === 'business' && !d.local) {
    const m = BUSINESS_MODULES.find((m) => m.key === key);
    Object.assign(item, {
      form: [
        ...m.fields.filter((f) => !f.readonly && f.kind !== 'files'),
        ...['ownerId', 'deptId']
          .filter((key) => !m.fields.some((f) => f.key === key))
          .map((key) => ({
            key,
            label: key === 'ownerId' ? '负责人' : '所属部门',
            kind: key === 'ownerId' ? 'member' : 'department',
          })),
      ],
      operations: [
        'create',
        'update',
        'transition',
        ...(m.area === 'research' ? ['delete'] : []),
      ],
      context: `${d.endpoint}/context`,
    });
  }
  if (d.family === 'finance') {
    const def = FINANCE_DEFINITIONS[key];
    Object.assign(item, {
      form: def.fields.filter((f) => !f.readonly && f.kind !== 'files'),
      operations: ['create', 'update', 'transition'],
      context: `${d.endpoint}/context`,
    });
  }
  if (d.family === 'resource') {
    Object.assign(item, {
      endpoint: '/api/rbac/resources',
      form: fields(
        {
          name: '名称',
          ...resourceFields[key],
          phone: '企业电话',
          email: '企业邮箱',
          notes: '备注',
          budget: '预算金额',
          cost: '成本金额',
          status: '状态',
          ownerId: '负责人ID',
          deptId: '部门ID',
        },
        ['name'],
      ),
      operations: ['create', 'update', 'delete'],
      context: '/api/rbac/context',
    });
    if (key === 'customer') {
      item.operations.push('transition');
      item.form.push({
        key: 'destination',
        label: '新客户归属：mine本人（公海录入后领取）或pool公海；仅新建使用',
        required: true,
      });
    }
  }
  if (d.key.startsWith('hr.')) {
    const m = HR_MODULES[key];
    Object.assign(item, {
      form: fields(
        Object.fromEntries(
          Object.entries(HR_FIELDS[m.type] || {}).filter(([key]) =>
            (HR_EDITABLE[m.type] || []).includes(key),
          ),
        ),
        ['name', ...(m.required || [])],
      ),
      operations: key === 'payroll' ? [] : ['create', 'update'],
      context: '/api/oa/context',
      statusOptions: m.statusOptions,
    });
  }
  if (d.key === 'oa.employees')
    Object.assign(item, {
      form: fields(
        Object.fromEntries(
          employeeEditable.map((key) => [
            key,
            OA_FIELDS.oa_employee[key] || key,
          ]),
        ),
        ['name', 'employeeNo', 'deptId', 'position', 'joinDate'],
      ),
      operations: ['create', 'update'],
      context: '/api/oa/context',
    });
  if (d.key === 'oa.leaves')
    Object.assign(item, {
      form: fields(
        {
          leaveType: '请假类型',
          startAt: '开始时间',
          endAt: '结束时间',
          reason: '原因',
        },
        ['leaveType', 'startAt', 'endAt', 'reason'],
      ),
      operations: ['create', 'update', 'transition'],
      context: '/api/oa/context',
    });
  if (d.key === 'oa.attendance')
    Object.assign(item, {
      form: fields({
        checkIn: '签到时间',
        checkOut: '签退时间',
        status: '状态',
      }),
      operations: [],
      context: '/api/oa/context',
      readonlyReason: '考勤由本人实时签到/签退生成，不允许任意增删改历史打卡',
    });
  if (d.key === 'oa.employee-changes')
    Object.assign(item, {
      form: fields(
        {
          employeeId: '员工ID',
          changeType: 'transfer/salary/both',
          effectiveDate: '生效日期',
          gradeId: '目标职级ID',
          salary: '薪资结构对象',
          reason: '原因',
        },
        ['employeeId', 'changeType', 'effectiveDate', 'reason'],
      ),
      operations: ['create', 'update', 'transition'],
      context: `${d.endpoint}/options`,
    });
  if (d.family === 'system' && system[key])
    Object.assign(item, {
      endpoint: `/api/rbac/${key}`,
      form: system[key],
      operations: ['create', 'update', 'delete'],
      context: '/api/rbac/context',
      secretFields: key === 'users' ? ['password'] : [],
    });
  if (d.key === 'payroll.profiles')
    Object.assign(item, {
      operations: ['create', 'update'],
      context: '/api/oa/payroll/options',
      form: fields(
        {
          employeeId: '员工ID',
          effectiveMonth: '生效月份',
          baseSalary: '基本工资',
          allowance: '津贴',
          performanceBase: '绩效基数',
          socialInsurance: '社保',
          housingFund: '公积金',
          tax: '个税',
          note: '说明',
        },
        [
          'employeeId',
          'effectiveMonth',
          'baseSalary',
          'allowance',
          'performanceBase',
          'socialInsurance',
          'housingFund',
          'tax',
          'note',
        ],
      ),
    });
  if (d.key === 'payroll.batches')
    Object.assign(item, {
      operations: ['create', 'transition'],
      context: '/api/oa/payroll/options',
      form: fields({ period: '工资月份', employeeIds: '员工ID数组' }, [
        'period',
        'employeeIds',
      ]),
    });
  if (d.key === 'payroll.standards')
    Object.assign(item, {
      operations: ['create', 'update'],
      context: '/api/oa/payroll/standards',
      form: fields(
        {
          gradeId: '职级ID',
          effectiveMonth: '生效月份',
          baseSalary: '基本工资',
          allowance: '津贴',
          performanceBase: '绩效基数',
          socialInsurance: '社保',
          housingFund: '公积金',
          tax: '个税',
          note: '说明',
        },
        [
          'gradeId',
          'effectiveMonth',
          'baseSalary',
          'allowance',
          'performanceBase',
          'socialInsurance',
          'housingFund',
          'tax',
          'note',
        ],
      ),
    });
  if (d.key === 'finance.journals')
    item.form.push({
      key: 'lines',
      label: '凭证分录',
      kind: 'journalLines',
      required: true,
      itemFields: {
        subject: '科目编码',
        debit: '借方金额（元）',
        credit: '贷方金额（元）',
        accountId: '现金/银行科目必填资金账户ID',
        partnerId: '可选往来单位ID',
        billId: '可选原始单据ID',
        cashflow: '资金分录必填：经营/投资/筹资/期初',
      },
      description: '2至200条，借贷平衡；每行只能有一方金额大于0',
    });
  if (d.key === 'finance.payments')
    item.form.push({
      key: 'allocations',
      label: '核销明细',
      kind: 'allocations',
      required: true,
      itemFields: {
        billId: '同一往来单位的已记账应收应付ID',
        amount: '核销金额（元）',
      },
      description: '核销金额合计必须等于收付款总额',
    });
  if (
    d.family === 'finance' &&
    ['receivables', 'payables', 'expenses'].includes(key)
  )
    item.form.push({
      key: 'sourceId',
      label: '可选业务来源ID',
      kind: 'relation',
      description: '只从可见且满足生成条件的真实业务单据选择，不可猜测',
    });
  if (d.key === 'notifications.mine')
    Object.assign(item, {
      operations: ['transition'],
      form: [],
      endpoint: '/api/notifications',
    });
  if (d.key === 'oa.approvals')
    Object.assign(item, {
      operations: ['transition'],
      transitionOptions: [
        {
          action: 'review',
          decision: 'approved 或 rejected',
          reviewNote: '审批意见，拒绝时必填',
        },
      ],
    });
  if (d.key === 'oa.leaves')
    item.transitionOptions = [
      { action: 'cancel', description: '撤回本人待审批申请' },
      {
        action: 'review',
        decision: 'approved 或 rejected',
        reviewNote: '审批意见',
      },
    ];
  if (d.key === 'oa.attendance')
    Object.assign(item, {
      operations: ['create'],
      form: [
        {
          key: 'action',
          label: '实时打卡',
          kind: 'select',
          options: ['in', 'out'],
          required: true,
          description:
            'in为签到，out为签退。时间由服务器生成；不能伪造历史打卡。',
        },
      ],
      readonlyReason: '历史打卡不可随意增删改，仅支持当前账号实时签到、签退。',
    });
  if (d.key === 'notifications.mine')
    item.transitionOptions = [
      { action: 'read', description: '标为已读' },
      {
        action: 'remove',
        description: '移除本人通知，需签收的通知仍遵循先签收规则',
      },
    ];
  if (item.operations.length === 0)
    item.readonlyReason ||=
      '该数据为系统生成的记录或只读视图，需操作对应业务单据，不允许直接篡改或删除。';
  item.form = [
    ...new Map(
      item.form.map((f) => {
        let kind = f.kind || 'text';
        if (f.key === 'contacts') kind = 'contacts';
        if (['budget', 'cost'].includes(f.key)) kind = 'money';
        return [f.key, { ...f, kind }];
      }),
    ).values(),
  ];
  if (d.family === 'resource') {
    if (d.family === 'resource')
      Object.assign(
        item.form.find((f) => f.key === 'status'),
        { kind: 'select', options: ['active', 'archived'] },
      );
    for (const f of item.form) {
      if (f.key === 'customerTags')
        f.description = '标签使用文本字符串，多项用逗号分隔';
      if (f.key === 'contacts')
        f.description =
          '完整数组，每项name必填，phone/email/position/role为字符串；不得覆盖其他联系人';
    }
  }
  for (const f of item.form) {
    if (
      d.key.startsWith('payroll.') &&
      [
        'baseSalary',
        'allowance',
        'performanceBase',
        'socialInsurance',
        'housingFund',
        'tax',
      ].includes(f.key)
    ) {
      f.kind = 'money';
      f.description = '金额单位为元，不是分';
    }
    if (f.kind === 'items')
      f.itemFields =
        d.family === 'finance'
          ? {
              name: '明细说明（字符串）',
              date: '日期YYYY-MM-DD',
              amount: '金额（数字）',
            }
          : {
              name: '明细名称（字符串）',
              quantity: '正整数数量',
              price: '单价（数字，最多两位小数），字段名是price，不是unitPrice',
            };
    if (f.kind === 'acceptanceItems')
      f.itemFields = {
        name: '验收项目',
        criteria: '验收标准',
        result: '待验收/通过/不通过',
        rectification: '整改要求（不通过时必填）',
      };
    if (f.kind === 'comparisonRows')
      f.itemFields = {
        dimension: '比较维度',
        ours: '本方情况',
        theirs: '对方情况',
        ourEvidence: '本方证据',
        theirEvidence: '对方证据',
      };
    if (f.kind === 'members' || f.kind === 'relations')
      f.description = '真实ID组成的数组，必须从可访问的选项或查询结果选择';
  }
  if (
    d.key.startsWith('hr.') &&
    item.operations.length > 0 &&
    !item.form.some((f) => f.key === 'ownerId')
  )
    item.form.push({
      key: 'ownerId',
      label: '关联员工账号（仅新增可指定）',
      kind: 'member',
    });
  if (d.key === 'oa.leaves')
    Object.assign(
      item.form.find((f) => f.key === 'leaveType'),
      {
        kind: 'select',
        options: ['annual', 'personal', 'sick', 'other'],
        description:
          'annual年假，personal事假，sick病假，other其他；开始结束时间需含时区',
      },
    );
  for (const f of item.form) {
    if (f.key === 'policies') {
      f.description = f.label;
      f.label = '权限策略';
    }
    if (f.key === 'destination') {
      f.description = f.label;
      f.label = '客户归属';
      f.kind = 'select';
      f.options = ['mine', 'pool'];
    }
  }
  return item;
});
export const operationSchemaTool = {
  type: 'function',
  function: {
    name: 'inspect_platform_operation',
    description: `在准备增删改查操作前读取真实表单、关联选项及记录权限/版本。recordId为空读取新增表单；已有记录必须先用read_platform_data解析真实ID再读取。禁止猜ID。目录：${OPERATION_CATALOG.map(
      (d) => `${d.key}=${d.title}`,
    ).join('；')}`,
    strict: true,
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['dataset', 'recordId', 'policyType'],
      properties: {
        dataset: { type: 'string', enum: OPERATION_CATALOG.map((d) => d.key) },
        recordId: { type: 'string' },
        policyType: {
          type: 'string',
          description:
            '仅维护角色权限时填写具体资源类型（如customer或biz_leads）；其他情况为空。',
        },
      },
    },
  },
};
export const operationPlanTool = {
  type: 'function',
  function: {
    name: 'prepare_platform_operations',
    description:
      '准备一份完整操作清单，支持跨模块、批量客户和多个联系人。先inspect对应表单及记录。valuesJson使用真实字段JSON对象，数组保持数组，清空字段使用空值。不要发送任意接口、SQL或密码。必须包含用户要求的每一条操作，不可只返回第一条。已要求执行的普通增改execution=execute；仅草稿execution=preview；删除及流程动作必须先展示确认。仍有必填或歧义时向用户提问，不调用本工具。',
    strict: true,
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['summary', 'expectedCount', 'execution', 'operations'],
      properties: {
        summary: { type: 'string' },
        expectedCount: { type: 'integer', minimum: 1, maximum: 20 },
        execution: { type: 'string', enum: ['preview', 'execute'] },
        operations: {
          type: 'array',
          minItems: 1,
          maxItems: 20,
          items: {
            type: 'object',
            additionalProperties: false,
            required: [
              'dataset',
              'operation',
              'recordId',
              'valuesJson',
              'label',
            ],
            properties: {
              dataset: {
                type: 'string',
                enum: OPERATION_CATALOG.map((d) => d.key),
              },
              operation: {
                type: 'string',
                enum: ['create', 'update', 'delete', 'transition'],
              },
              recordId: { type: 'string' },
              valuesJson: { type: 'string' },
              label: { type: 'string' },
            },
          },
        },
      },
    },
  },
};
