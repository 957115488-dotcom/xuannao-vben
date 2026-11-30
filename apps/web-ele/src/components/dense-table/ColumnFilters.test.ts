import { expect, test, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import ListTable from './ListTable';
import DenseColumn from './DenseColumn.vue';
import ColumnFilters from './ColumnFilters.vue';
import { filterLocalRows, inferFilterKind, type ColumnFilter } from './filters';

test('filters cover all local rows before pagination and combine values, labels and ranges', () => {
  const rows = Array.from({length:35},(_,index)=>({id:index,name:`员工${index}`,status:index===30?'active':'draft',amount:index*100,date:'2026-11-30'}));
  const columns = [{id:'status',label:'状态',keys:['status'],kind:'select' as const,labels:{active:'启用',draft:'草稿'}}];
  const filters: ColumnFilter[] = [{keys:['status'],keyword:'',values:['active']},{keys:['amount'],keyword:'',values:[],rangeType:'number',min:'3000',max:'3000'}];
  expect(filterLocalRows(rows,filters,columns).map(row=>row.id)).toEqual([30]);
  expect(filterLocalRows(rows,[{keys:['status'],keyword:'启用',values:[]}],columns).map(row=>row.id)).toEqual([30]);
  expect(filterLocalRows([{status:'***'}],[{keys:['status'],keyword:'***',values:[]}],columns)).toEqual([]);
});

test('three fields include prefix controls; more filters persist when collapsed and reset restores rows', async () => {
  const router=createRouter({history:createMemoryHistory(),routes:[{path:'/',component:{render:()=>null}}]}); await router.push('/');
  const root=document.createElement('div');document.body.append(root);
  const prefix=ref('');
  const rows=Array.from({length:35},(_,i)=>({name:`记录${i}`,category:i===30?'唯一分类':'普通',status:'draft',count:i}));
  const app=createApp({render:()=>h(ListTable,{data:rows,tableKey:'filter-behavior'}, {
    'filter-prefix':()=>h('input',{'aria-label':'综合搜索','data-filter-key':'__keyword',value:prefix.value}),
    default:()=>[h(DenseColumn,{prop:'name',label:'名称'}),h(DenseColumn,{prop:'status',label:'状态',sortLabels:{draft:'草稿'}}),h(DenseColumn,{prop:'category',label:'分类'}),h(DenseColumn,{prop:'count',label:'数量'})],
  })});app.use(router);
  const button=(text:string)=>[...root.querySelectorAll('button')].find(node=>node.textContent?.includes(text)) as HTMLButtonElement;
  try {
    app.mount(root);await nextTick();
    expect(root.querySelectorAll('.column-filter-field')).toHaveLength(3);
    button('更多筛选').click();await nextTick();
    expect(root.querySelectorAll('.column-filter-field')).toHaveLength(5);
    const input=root.querySelector('[data-column-filter="category"] input') as HTMLInputElement;
    input.value='唯一分类';input.dispatchEvent(new Event('input',{bubbles:true}));await nextTick();
    button('查询').click();await nextTick();
    await vi.waitFor(()=>expect(root.querySelectorAll('tbody tr')).toHaveLength(1));
    expect(root.querySelector('tbody')?.textContent).toContain('记录30');
    expect(root.querySelector('.el-pagination__total')?.textContent).toContain('1');
    button('收起筛选').click();await nextTick();
    expect(root.querySelectorAll('.column-filter-field')).toHaveLength(3);
    expect(button('更多筛选').textContent).toContain('1');
    expect(root.querySelectorAll('tbody tr')).toHaveLength(1);
    button('重置').click();await nextTick();
    await vi.waitFor(()=>expect(root.querySelectorAll('tbody tr')).toHaveLength(20));
    expect(root.querySelector('.el-pagination__total')?.textContent).toContain('35');
    (root.querySelector('button[aria-label="筛选分类"]') as HTMLButtonElement).click();await nextTick();
    expect(root.querySelector('[data-column-filter="category"]')).not.toBeNull();
  } finally {app.unmount();root.remove();}
});


test('business metadata takes precedence over text storage; exact choices do not match similar labels', () => {
  expect(inferFilterKind(['deptId'],'部门',{d1:'研发部'},'department')).toBe('department');
  expect(inferFilterKind(['position'],'岗位',{研发工程师:'研发工程师'},'text')).toBe('select');
  expect(inferFilterKind(['position'],'岗位',{},'select')).toBe('select');
  expect(inferFilterKind(['position'],'客户职务',undefined,'text')).toBe('text');
  expect(inferFilterKind(['notes'],'备注',undefined,'textarea')).toBe('text');
  const rows=[{id:1,position:'研发工程师',deptId:'d1'},{id:2,position:'高级研发工程师',deptId:'d2'}];
  expect(filterLocalRows(rows,[{keys:['position'],keyword:'',values:['研发工程师']}],[]).map(r=>r.id)).toEqual([1]);
  expect(filterLocalRows(rows,[{keys:['position'],keyword:'研发工程师',values:[]}],[])).toHaveLength(2);
  expect(filterLocalRows(rows,[{keys:['deptId'],keyword:'',values:['d1']}],[{id:'deptId',label:'部门',keys:['deptId'],kind:'select',labels:{d1:'同名部门',d2:'同名部门'}}]).map(r=>r.id)).toEqual([1]);
});


test('department choices preserve the selected node while submitting exact IDs and names for its requested scope', async () => {
  const root=document.createElement('div');document.body.append(root);
  const model=ref<ColumnFilter[]>([{keys:['deptId'],keyword:'',values:['rd','研发中心'],selection:['rd'],includeChildren:true}]);
  const departments=[{id:'rd',name:'研发中心',parentId:''},{id:'backend',name:'后端组',parentId:'rd'},{id:'sales',name:'销售中心',parentId:''}];
  const app=createApp({render:()=>h(ColumnFilters,{columns:[{id:'deptId',label:'部门',keys:['deptId'],kind:'department',departments}],modelValue:model.value,'onUpdate:modelValue':(value:ColumnFilter[])=>model.value=value})});
  const query=()=>[...root.querySelectorAll('button')].find(button=>button.textContent?.includes('查询'))!.click();
  try {
    app.mount(root);await nextTick();query();await nextTick();
    expect(model.value[0]?.selection).toEqual(['rd']);
    expect(model.value[0]?.values).toEqual(['rd','backend','研发中心','后端组']);
    expect(root.querySelectorAll('.el-select__tags-text')).toHaveLength(1);
    model.value=[{keys:['deptId'],keyword:'',values:['rd','研发中心'],selection:['rd'],includeChildren:false}];
    await nextTick();query();await nextTick();
    expect(model.value[0]?.values).toEqual(['rd','研发中心']);
    expect(model.value[0]?.includeChildren).toBe(false);
  } finally {app.unmount();root.remove();}
});
