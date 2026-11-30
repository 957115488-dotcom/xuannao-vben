import type { BusinessContext, BusinessRow } from '#/api/business';
const escape=(value:unknown)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function printQuote(row:BusinessRow, context?:BusinessContext) {
  const popup=window.open('','_blank');if(!popup)return false;
  popup.opener=null;
  const customer=context?.relations.customerId?.find(c=>c.id===row.customerId)?.name||'—';
  const money=(n:unknown)=>typeof n==='number'?n.toFixed(2):'—';
  popup.document.write(`<!doctype html><html lang="zh-CN"><head><title>${escape(row.name)}</title><style>body{font:14px sans-serif;margin:40px;color:#172333}h1{font-size:24px}table{width:100%;border-collapse:collapse;margin:24px 0}td,th{border:1px solid #ddd;padding:12px;text-align:left}footer{white-space:pre-wrap}button{padding:8px 20px}@media print{button{display:none}}</style></head><body><button id="print">打印 / 另存 PDF</button><h1>${escape(row.name)}</h1><p>客户：${escape(customer)}</p><p>状态：${escape(context?.statuses[row.status||'']||row.status)}${['approved','completed'].includes(row.status||'')?'':'（未经报价审批确认）'}</p><p>报价编号：${escape(row.id)}　版次：${escape(row.revisionNo||1)}　有效期：${escape(row.dueDate)}</p><table><thead><tr><th>序号</th><th>产品 / 服务</th><th>数量</th><th>含税单价</th><th>金额</th></tr></thead><tbody>${(Array.isArray(row.items)?row.items:[]).map((item:any,i:number)=>`<tr><td>${i+1}</td><td>${escape(item.name)}</td><td>${escape(item.quantity)}</td><td>${escape(money(item.price))}</td><td>${escape(money(item.total))}</td></tr>`).join('')}</tbody></table><p>含税合计：¥ ${escape(money(row.amount))}</p><footer>${escape(row.notes)}</footer></body></html>`);
  popup.document.close();popup.document.getElementById('print')!.onclick=()=>popup.print();return true;
}
