import { expect, test } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { parseOffice } from './office';
import { createXlsxBlob } from '../../views/oa/xlsx';
const zip = (files: Record<string, string>) =>
  zipSync(
    Object.fromEntries(
      Object.entries(files).map(([key, value]) => [key, strToU8(value)]),
    ),
  );
const noImage = () => {
  throw new Error('External images must not be loaded');
};

test('Word content remains text, tables are retained and external images are ignored', () => {
  const bytes = zip({
    'word/document.xml':
      '<w:document xmlns:w="urn:w" xmlns:a="urn:a" xmlns:r="urn:r"><w:body><w:p><w:r><w:t>&lt;script&gt;alert(1)&lt;/script&gt;</w:t></w:r><a:blip r:embed="r1"/></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>培训目标</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>',
    'word/_rels/document.xml.rels':
      '<Relationships><Relationship Id="r1" Target="https://example.org/private.png" TargetMode="External"/></Relationships>',
  });
  const result = parseOffice(bytes, 'docx', noImage);
  expect(result[0]?.blocks).toEqual([
    { text: '<script>alert(1)</script>' },
    { rows: [['培训目标']] },
  ]);
});

test('Excel preview reads generated templates without evaluating formulas', async () => {
  const blob = createXlsxBlob(
    '明细',
    ['姓名', '金额'],
    [
      ['张三', 80],
      ['=SUM(A1)', 100],
    ],
  );
  const sheets = parseOffice(
    new Uint8Array(await blob.arrayBuffer()),
    'xlsx',
    noImage,
  );
  expect(sheets[0]?.name).toBe('明细');
  expect(sheets[0]?.blocks[0]?.rows).toEqual([
    ['姓名', '金额'],
    ['张三', '80'],
    ['=SUM(A1)', '100'],
  ]);
});

test('PPT preview follows presentation order, not ZIP filename order', () => {
  const bytes = zip({
    'ppt/presentation.xml':
      '<p:presentation xmlns:p="urn:p" xmlns:r="urn:r"><p:sldIdLst><p:sldId r:id="r2"/><p:sldId r:id="r1"/></p:sldIdLst></p:presentation>',
    'ppt/_rels/presentation.xml.rels':
      '<Relationships><Relationship Id="r1" Target="slides/slide1.xml"/><Relationship Id="r2" Target="slides/slide2.xml"/></Relationships>',
    'ppt/slides/slide1.xml':
      '<p:sld xmlns:p="urn:p" xmlns:a="urn:a"><a:p><a:r><a:t>第二页</a:t></a:r></a:p></p:sld>',
    'ppt/slides/slide2.xml':
      '<p:sld xmlns:p="urn:p" xmlns:a="urn:a"><a:p><a:r><a:t>第一页</a:t></a:r></a:p></p:sld>',
  });
  const result = parseOffice(bytes, 'pptx', noImage);
  expect(result.map((s) => s.blocks[0]?.text)).toEqual(['第一页', '第二页']);
});

test('invalid Office data fails clearly and ZIP entry counts are bounded', () => {
  expect(() =>
    parseOffice(zip({ 'missing.xml': '<x/>' }), 'docx', noImage),
  ).toThrow('不是有效');
  expect(() =>
    parseOffice(
      zip(
        Object.fromEntries(
          Array.from({ length: 5001 }, (_, i) => [`${i}.xml`, '<x/>']),
        ),
      ),
      'docx',
      noImage,
    ),
  ).toThrow('过大');
});
