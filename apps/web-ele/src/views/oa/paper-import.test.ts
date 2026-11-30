import { execFileSync } from 'node:child_process';
import { describe, expect, test } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { writeFileSync } from 'node:fs';
import {
  createPaperTemplate,
  parsePaperRows,
  readPaperWorkbook,
} from './paper-import';
import { questionErrors } from './paper-model';

async function template() {
  return new Uint8Array(await createPaperTemplate().arrayBuffer());
}
describe('paper template import', () => {
  test('imported questions save and reload through the real paper handler using an isolated database', async () => {
    const imported = readPaperWorkbook(await template());
    const script = `
      import { readFileSync } from 'node:fs';
      import assert from 'node:assert/strict';
      import { openStore } from './apps/rbac-server/store.mjs';
      import { migrateOa } from './apps/rbac-server/oa-model.mjs';
      import { handleTrainingLearning } from './apps/rbac-server/training-learning.mjs';
      const imported=JSON.parse(readFileSync(0,'utf8'));
      const store=openStore(':memory:');
      try {
        migrateOa(store);
        const actor=store.load().users.find(u=>u.username==='vben');
        const path='/api/oa/learning/papers',url=new URL('http://localhost'+path);
        let saved,result;
        handleTrainingLearning({path,url,method:'POST',body:{name:imported.name,questions:imported.questions},state:store.load(),actor,store,project:()=>null,send:value=>{saved=value;}});
        assert(saved.id);
        handleTrainingLearning({path,url,method:'GET',body:{},state:store.load(),actor,store,project:()=>null,send:value=>{result=value;}});
        const paper=result.items.find(r=>r.id===saved.id);
        assert.equal(paper.name,imported.name);
        assert.deepEqual(paper.questions.map(q=>q.answers),imported.questions.map(q=>q.answers));
        assert.equal(paper.status,'draft');
        process.stdout.write('roundtrip-ok');
      } finally {store.close();}
    `;
    const output = execFileSync(
      process.execPath,
      ['--input-type=module', '-e', script],
      { input: JSON.stringify(imported), encoding: 'utf8' },
    );
    expect(output).toContain('roundtrip-ok');
  });
  test('generated Excel template round trips all supported question types and answers', async () => {
    const bytes = await template();
    const result = readPaperWorkbook(bytes);
    expect(result.issues).toEqual([]);
    expect(result.name).toBe('信息安全培训测验');
    expect(result.total).toBe(100);
    expect(result.questions.map((q) => q.kind)).toEqual([
      'single',
      'multiple',
      'boolean',
      'blank',
      'short',
    ]);
    expect(result.questions.map((q) => q.answers)).toEqual([
      ['A'],
      ['A', 'C'],
      ['true'],
      ['双重', '双因素'],
      [
        '立即更改密码、撤销异常会话、通知安全负责人并保留证据。按措施完整性评分。',
      ],
    ]);
    expect(result.questions.every((q) => !questionErrors(q).length)).toBe(true);
    expect(new Set(result.questions.map((q) => q.id)).size).toBe(5);
    if (process.env.PAPER_TEMPLATE_OUTPUT)
      writeFileSync(process.env.PAPER_TEMPLATE_OUTPUT, bytes);
  });
  test('reads Excel shared strings, absolute relationship targets and skips blank rows', async () => {
    const files = unzipSync(await template());
    const xml = strFromU8(files['xl/worksheets/sheet1.xml']!);
    files['xl/worksheets/sheet1.xml'] = strToU8(
      xml
        .replace(
          '<c r="C2" s="2" t="inlineStr"><is><t xml:space="preserve">收到陌生邮件中的可疑链接时，应该如何处理？</t></is></c>',
          '<c r="C2" t="s"><v>0</v></c>',
        )
        .replace(
          '</sheetData>',
          '<row r="8"><c r="A8" t="inlineStr"><is><t> </t></is></c></row></sheetData>',
        ),
    );
    files['xl/sharedStrings.xml'] = strToU8(
      '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><r><t>题干 &amp; </t></r><r><t>补充说明</t></r></si></sst>',
    );
    files['xl/_rels/workbook.xml.rels'] = strToU8(
      strFromU8(files['xl/_rels/workbook.xml.rels']!).replace(
        'Target="worksheets/sheet1.xml"',
        'Target="/xl/worksheets/sheet1.xml"',
      ),
    );
    const result = readPaperWorkbook(zipSync(files));
    expect(result.issues).toEqual([]);
    expect(result.questions[0]?.title).toBe('题干 & 补充说明');
    expect(result.questions.length).toBe(5);
  });
  test('formula cells are reported by spreadsheet row instead of silently importing cached values', async () => {
    const files = unzipSync(await template());
    files['xl/worksheets/sheet1.xml'] = strToU8(
      strFromU8(files['xl/worksheets/sheet1.xml']!).replace(
        '<c r="D2" s="2" t="inlineStr"><is><t xml:space="preserve">20</t></is></c>',
        '<c r="D2"><f>10+20</f><v>30</v></c>',
      ),
    );
    expect(readPaperWorkbook(zipSync(files)).issues).toContainEqual({
      row: 2,
      message: '不支持公式，请粘贴为文本或数值',
    });
  });
  test('reports incomplete options, invalid answers, scores and inconsistent names with row numbers', () => {
    const result = parsePaperRows([
      {
        number: 2,
        values: [
          '测验',
          '多选',
          '题目',
          '2.5',
          '甲',
          '',
          '丙',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          'A',
        ],
      },
      {
        number: 5,
        values: [
          '另一张',
          '判断',
          '题目',
          '20',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          'A',
        ],
      },
    ]);
    expect(
      result.issues.some((e) => e.row === 2 && e.message.includes('整数')),
    ).toBe(true);
    expect(
      result.issues.some((e) => e.row === 2 && e.message.includes('全部选项')),
    ).toBe(true);
    expect(
      result.issues.some(
        (e) => e.row === 2 && e.message.includes('至少选择两个'),
      ),
    ).toBe(true);
    expect(
      result.issues.some(
        (e) => e.row === 5 && e.message.includes('一个试卷名称'),
      ),
    ).toBe(true);
    expect(
      result.issues.some(
        (e) => e.row === 5 && e.message.includes('有效的正确答案'),
      ),
    ).toBe(true);
  });
  test('rejects malformed files and altered headers; does not execute text beginning with formula characters', async () => {
    expect(() => readPaperWorkbook(new Uint8Array([1, 2, 3]))).toThrow();
    const files = unzipSync(await template());
    files['xl/worksheets/sheet1.xml'] = strToU8(
      strFromU8(files['xl/worksheets/sheet1.xml']!).replace(
        '试卷名称',
        '错误表头',
      ),
    );
    expect(() => readPaperWorkbook(zipSync(files))).toThrow('表头');
    const result = parsePaperRows([
      {
        number: 2,
        values: [
          '测验',
          '单选',
          '=1+1 是多少？',
          '100',
          '1',
          '2',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          'B',
        ],
      },
    ]);
    expect(result.issues).toEqual([]);
    expect(result.questions[0]?.title).toBe('=1+1 是多少？');
  });
});
