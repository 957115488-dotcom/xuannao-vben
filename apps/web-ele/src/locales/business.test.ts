import { afterEach, expect, test } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import { i18n } from '@vben/locales';
import { ElInput, ElOption, ElSelect } from 'element-plus';
import { bt, businessMessage, businessMessageKey, localizeMenuTitles } from './business';
import keys from './business-source-keys.json';
import chineseSource from './langs/zh-CN/business.json?raw';
import englishSource from './langs/en-US/business.json?raw';
import modules from '../views/business/modules.json';
import navigation from '../router/business-navigation.json';
import ListTable from '../components/dense-table/ListTable';
import DenseColumn from '../components/dense-table/DenseColumn.vue';

afterEach(() => { i18n.global.locale.value = 'zh-CN'; });

test('navigation and research metadata have translations without mutating stored values', () => {
  const zh=JSON.parse(chineseSource),en=JSON.parse(englishSource);
  expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort());
  for(const [source,key] of Object.entries(keys))expect(zh[key]).toBe(source);
  const original = JSON.stringify(navigation);
  const localized = localizeMenuTitles(navigation);
  expect(JSON.stringify(navigation)).toBe(original);
  const walk = (nodes: any[]) => nodes.forEach(node => { expect(node.meta.title).toMatch(/^business\./); if(node.children)walk(node.children); });
  walk(localized);
  for(const module of modules.filter(m => m.area === 'research' || m.key === 'producthandoffs'))
    for(const text of [module.title,module.description,...module.fields.flatMap(f => [f.label,...('options' in f ? f.options || [] : [])])])
      if(/[\u4e00-\u9fff]/.test(text)) expect(keys).toHaveProperty(text);
  i18n.global.locale.value = 'en-US';
  expect(bt('通过')).toBe('Passed');
  expect(modules.find(m=>m.key==='buildruns')!.fields.find(f=>f.key==='result')!.options).toEqual(['成功','失败']);
  expect(businessMessage(businessMessageKey('请填写{field}'),{field:bt('标题')})).toBe('Please enter Title');
});

test('switching locale updates controls while retaining unsaved user content and option values', async () => {
  const input=ref('客户原文 Passed 中文'),category=ref('开发');
  i18n.global.locale.value='zh-CN';
  const root=document.createElement('div');document.body.append(root);
  const app=createApp({render:()=>h('form',[
    h('label',bt('标题')),h(ElInput,{modelValue:input.value,'onUpdate:modelValue':(v:string)=>input.value=v}),
    h(ElSelect,{modelValue:category.value,'onUpdate:modelValue':(v:string)=>category.value=v},()=>['开发','测试','生产'].map(value=>h(ElOption,{value,label:bt(value)}))),
    h('button',bt('保存')),
  ])});
  try{
    app.mount(root);await nextTick();
    i18n.global.locale.value='en-US';await nextTick();
    expect(root.textContent).toContain('Title');expect(root.textContent).toContain('Development');expect(root.textContent).toContain('Save');
    expect(root.querySelector('input')!.value).toBe('客户原文 Passed 中文');expect(category.value).toBe('开发');
    i18n.global.locale.value='zh-CN';await nextTick();expect(root.textContent).toContain('保存');expect(input.value).toBe('客户原文 Passed 中文');
  }finally{app.unmount();root.remove();}
});

test('language changes preserve column identity, action pinning and visible row order',async()=>{
  const router=createRouter({history:createMemoryHistory(),routes:[{path:'/',component:{render:()=>null}}]});await router.push('/');
  const root=document.createElement('div');document.body.append(root);
  const app=createApp({render:()=>h(ListTable,{tableKey:'locale-state',data:[{name:'研发原文',status:'通过'}]},()=>[
    h(DenseColumn,{prop:'name',label:bt('标题')}),h(DenseColumn,{prop:'status',label:bt('状态')},{default:({row}:any)=>bt(row.status)}),h(DenseColumn,{label:bt('操作')},{default:()=>h('button',bt('查看详情'))}),
  ])});app.use(router);
  try{app.mount(root);await nextTick();i18n.global.locale.value='en-US';await nextTick();
    expect(root.textContent).toContain('研发原文');expect(root.textContent).toContain('Passed');
    expect(root.querySelector('th:last-child')!.textContent).toContain('Actions');
    expect(root.querySelector('th:last-child')!.className).toContain('el-table-fixed-column--right');
    expect(root.querySelector('[aria-label="Column Settings"]')).not.toBeNull();
  }finally{app.unmount();root.remove();localStorage.removeItem('dense-table-widths:v1:/:locale-state');}
});
