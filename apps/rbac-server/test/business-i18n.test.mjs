import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {createApp} from '../server.mjs';
import {businessErrorMessage} from '../business-i18n.mjs';
import {BUSINESS_MODULES,FLOWS,STATUS_LABELS} from '../business-model.mjs';
import keys from '../../web-ele/src/locales/business-source-keys.json' with {type:'json'};

test('research workflow messages are covered and parameterized errors keep values separate',()=>{
 for(const module of BUSINESS_MODULES.filter(m=>m.area==='research'||m.key==='producthandoffs'))
  for(const step of FLOWS[module.flow]){assert(keys[step.label],step.label);for(const state of [step.from,step.to])if(STATUS_LABELS[state])assert(keys[STATUS_LABELS[state]],state);}
 const source=readFileSync(new URL('../research-rules.mjs',import.meta.url),'utf8');
 for(const [,message] of source.matchAll(/fail\('([^']+)'\)/g))assert(businessErrorMessage(message).messageKey,message);
 assert.deepEqual(businessErrorMessage('标题不能为空且长度不能超过 200').messageParams,{field:'标题',max:'200'});
 assert.deepEqual(businessErrorMessage('客户自己填写的说明'),{});
});

test('English requests preserve Chinese business data and return translatable validation errors',async t=>{
 const {server,store}=createApp({dbPath:':memory:'});server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));store.close();});
 const call=async(path,token,body)=>{const r=await fetch(`http://127.0.0.1:${server.address().port}/api${path}`,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','Accept-Language':'en-US',...(token?{Authorization:`Bearer ${token}`}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,...await r.json()};};
 const login=await call('/auth/login',null,{username:'vben',password:'Vben#2026!'}),token=login.data.accessToken;
 const context=(await call('/business/environments/context',token)).data;
 const body={name:'客户原始名称',deptId:context.me.deptId,category:'开发',address:'http://example.test',configuration:'原始配置说明',recovery:'原始备份方案'};
 const saved=await call('/business/environments',token,body);assert.equal(saved.status,200,saved.message);
 const detail=(await call('/business/environments/'+saved.data.id,token)).data;
 assert.equal(detail.name,body.name);assert.equal(detail.configuration,body.configuration);assert.equal(detail.category,'开发');
 const invalid=await call('/business/environments',token,{...body,category:'Development'});assert.equal(invalid.status,400);
 assert.equal(invalid.messageKey,'business.invalid_option_for_value');assert.deepEqual(invalid.messageParams,{field:'环境类型'});
 const missing=await call('/business/environments',token,{...body,name:''});assert.equal(missing.status,400);assert(missing.messageKey);
});
