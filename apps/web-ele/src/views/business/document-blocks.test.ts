import { expect, test } from 'vitest';
import { documentBlocks } from './document-blocks';

test('retains legacy plain text while rendering chapter headings, lists and tables',()=>{
 const blocks=documentBlocks('旧文档内容\r\n\r\n## 验收规则\n- 正常操作\n- 异常处理\n\n| 条件 | 结果 |\n| --- | --- |\n| 无权限 | 拒绝 |');
 expect(blocks.map(block=>block.kind)).toEqual(['paragraph','heading','list','table']);
 expect(blocks[0]?.text).toBe('旧文档内容');
 expect(blocks[2]?.items).toEqual(['正常操作','异常处理']);
 expect(blocks[3]?.rows).toEqual([['条件','结果'],['无权限','拒绝']]);
});

test('only recognizes attachment identifiers as embedded images; HTML and executable URLs stay text',()=>{
 const blocks=documentBlocks('<img src=x onerror=alert(1)>\n![危险](javascript:alert(1))\n![远程](https://example.com/a.png)\n![设计图](attachment:914834977034608995)');
 expect(blocks.slice(0,3).every(block=>block.kind==='paragraph')).toBe(true);
 expect(blocks[3]).toEqual({kind:'image',text:'设计图',fileId:'914834977034608995'});
});
