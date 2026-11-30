import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterTableRows } from '../table-filters.mjs';
import { openStore } from '../store.mjs';
import { migrateOa } from '../oa-model.mjs';
import { handleOa } from '../oa.mjs';
const url = (filters) =>
  new URL(
    `http://localhost/?columnFilters=${encodeURIComponent(JSON.stringify(filters))}`,
  );
const f = (keys, keyword, values = []) => ({ keys, keyword, values });
test('selection-only filters and inclusive ranges cannot match masked or missing fields', () => {
  const rows = [
    {id:1,status:'draft',amount:0,date:'2026-11-01T08:00:00Z'},
    {id:2,status:'approved',amount:10000,date:'2026-11-30'},
    {id:3,status:'approved',amount:20000,date:'2026-12-01'},
    {id:4,status:'***',amount:'***'},
  ];
  assert.deepEqual(filterTableRows(rows,url([f(['status'],'',['approved'])])).map(row=>row.id),[2,3]);
  const numeric = {...f(['amount'],''),rangeType:'number',min:'0',max:'10000'};
  assert.deepEqual(filterTableRows(rows,url([numeric])).map(row=>row.id),[1,2]);
  assert.deepEqual(filterTableRows(rows,url([numeric,{...f(['date'],''),rangeType:'date',min:'2026-11-02',max:'2026-11-30'}])).map(row=>row.id),[2]);
  assert.equal(filterTableRows(rows,url([f(['amount'],'***')])).length,0);
  assert.equal(filterTableRows([{_attachments:[{name:'入职材料.pdf'}]}],url([f(['attachmentNames'],'入职材料')])).length,1);
  assert.equal(filterTableRows([{}],url([f(['attachmentNames'],'入职材料')])).length,0);
  assert.throws(()=>filterTableRows(rows,url([{...numeric,min:'200',max:'100'}])),{status:400});
  assert.throws(()=>filterTableRows(rows,url([{...numeric,min:'NaN'}])),{status:400});
  assert.throws(()=>filterTableRows(rows,url([f(['_memberNames'],'private')])),{status:400});
});
test('column filters combine columns, match display aliases, attachments and normalized text without matching absent protected fields', () => {
  const rows = [
    {
      id: 1,
      name: 'ＡBC 项目',
      status: 'planned',
      notes: '***',
      files: [{ name: '课程说明.pdf' }],
    },
    { id: 2, name: 'ABC 培训', status: 'completed', notes: '公开说明' },
  ];
  assert.deepEqual(
    filterTableRows(
      rows,
      url([f(['name'], 'abc'), f(['status'], '已计划', ['planned'])]),
    ).map((r) => r.id),
    [1],
  );
  assert.deepEqual(
    filterTableRows(rows, url([f(['files'], '课程说明')])).map((r) => r.id),
    [1],
  );
  assert.equal(filterTableRows(rows, url([f(['salary'], '20000')])).length, 0);
  assert.equal(
    filterTableRows(rows, url([f(['notes'], '保密原文')])).length,
    0,
  );
  assert.throws(() => filterTableRows(rows, url([f(['_access'], 'full')])), {
    status: 400,
  });
  assert.throws(
    () => filterTableRows(rows, new URL('http://localhost/?columnFilters=bad')),
    { status: 400 },
  );
});
test('HR and employee filters run across all accessible rows before pagination and totals', (t) => {
  const store = openStore(':memory:');
  migrateOa(store);
  t.after(() => store.close());
  const actor = store.load().users.find((u) => u.username === 'vben');
  for (let i = 0; i < 25; i++)
    store.put('hr_records', {
      id: `table-filter-${i}`,
      type: 'oa_recruitment',
      tenantId: actor.tenantId,
      ownerId: actor.id,
      deptId: actor.deptId,
      name: `候选人 ${i}`,
      stage: i === 24 ? 'hired' : 'open',
      position: i === 24 ? '搜索验证岗位' : '其他岗位',
    });
  const columnFilters = JSON.stringify([
    f(['position'], '搜索验证岗位'),
    f(['stage'], '已录用', ['hired']),
  ]);
  const target = new URL(
    `http://localhost/api/oa/hr/recruitment?columnFilters=${encodeURIComponent(columnFilters)}`,
  );
  let result;
  assert(
    handleOa({
      path: target.pathname,
      url: target,
      method: 'GET',
      body: {},
      state: store.load(),
      actor,
      store,
      send: (data) => (result = data),
    }),
  );
  assert.equal(result.total, 1);
  assert.equal(result.items[0].name, '候选人 24');
  const employee = store.load().employees.find((e) => e.ownerId === actor.id);
  const employeeUrl = new URL(
    `http://localhost/api/oa/employees?columnFilters=${encodeURIComponent(JSON.stringify([f(['name'], employee.name)]))}`,
  );
  assert(
    handleOa({
      path: employeeUrl.pathname,
      url: employeeUrl,
      method: 'GET',
      body: {},
      state: store.load(),
      actor,
      store,
      send: (data) => (result = data),
    }),
  );
  assert(result.items.some((e) => e.id === employee.id));
  assert(result.items.every((e) => e.name.includes(employee.name)));
});
