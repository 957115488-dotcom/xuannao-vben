import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import {
  newQuestion,
  questionErrors,
  type PaperQuestion,
  type QuestionKind,
} from './paper-model';

export const paperHeaders = [
  '试卷名称',
  '题型',
  '题干',
  '分值',
  ...'ABCDEFGHIJ'.split('').map((c) => `选项${c}`),
  '正确答案',
];
export interface ImportIssue {
  row: number;
  message: string;
}
export interface PaperImport {
  name: string;
  questions: PaperQuestion[];
  issues: ImportIssue[];
  total: number;
}
const xml = (v: unknown) =>
  String(v ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const relNs =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
function sheet(rows: (string | number)[][], widths: number[]) {
  return `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="${ns}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((row, i) => `<row r="${i + 1}" ht="${i ? 64 : 28}" customHeight="1">${row.map((v, j) => `<c r="${String.fromCharCode(65 + j)}${i + 1}" s="${i ? 2 : 1}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`).join('')}</row>`).join('')}</sheetData>${widths.length === 15 ? '<dataValidations count="2"><dataValidation type="list" sqref="B2:B201" showErrorMessage="1" errorTitle="请选择题型" error="仅支持单选、多选、判断、填空、简答"><formula1>"单选,多选,判断,填空,简答"</formula1></dataValidation><dataValidation type="whole" operator="between" sqref="D2:D201" showErrorMessage="1" error="请输入1至100的整数"><formula1>1</formula1><formula2>100</formula2></dataValidation></dataValidations>' : ''}</worksheet>`;
}
export function createPaperTemplate(): Blob {
  const data: (string | number)[][] = [
    paperHeaders,
    [
      '信息安全培训测验',
      '单选',
      '收到陌生邮件中的可疑链接时，应该如何处理？',
      20,
      '核实来源后再决定是否打开',
      '直接点击',
      '转发给所有同事',
      '输入账号密码',
      '',
      '',
      '',
      '',
      '',
      '',
      'A',
    ],
    [
      '',
      '多选',
      '以下哪些做法有助于保护账号安全？',
      20,
      '使用独立的强密码',
      '将密码公开在群聊中',
      '启用双重验证',
      '与他人共用账号',
      '',
      '',
      '',
      '',
      '',
      '',
      'A,C',
    ],
    [
      '',
      '判断',
      '培训资料应按照公司的信息安全要求进行共享。',
      20,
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
      '正确',
    ],
    [
      '',
      '填空',
      '账号应启用____验证以增加安全保障。',
      20,
      ...Array(10).fill(''),
      '双重|双因素',
    ],
    [
      '',
      '简答',
      '发现账号疑似被盗时，应采取哪些处理措施？',
      20,
      ...Array(10).fill(''),
      '立即更改密码、撤销异常会话、通知安全负责人并保留证据。按措施完整性评分。',
    ],
  ];
  const instructions = [
    ['填写项目', '填写规则'],
    [
      '试卷名称',
      '在试题表第一道题填写，后续行可留空。同一文件仅导入一张试卷。',
    ],
    [
      '示例题目',
      '请将试题表中的五道示例替换为实际题目；每行一道题，保留首行表头。',
    ],
    ['题型', '单选、多选、判断、填空、简答。每张试卷 1～200 题。'],
    [
      '题干与选项',
      '题干不超过 4000 字；选项不超过 1000 字。单选、多选至少填写 A、B，可增加至 J；中间不要留空。',
    ],
    [
      '正确答案',
      '单选填写 A～J；多选填写 A,C 等，至少两个答案；判断填写 正确 或 错误，选项列留空。',
    ],
    [
      '填空与简答',
      '选项列留空。填空每题一个空，正确答案列填写标准答案，可用 | 分隔等价答案（最多10个，每个200字）。简答填写参考答案和评分要点（4000字内），提交后人工阅卷。',
    ],
    ['分值', '每题 1～100 分，整数；整张试卷总分必须为 100 分才能保存。'],
    [
      '文件格式',
      '使用 Excel 或 WPS 保存为 .xlsx。请保留“试题”工作表名称，不使用公式或合并单元格。',
    ],
    [
      '导入方式',
      '导入后先检查预览，可替换当前题目或追加题目；确认后仍可编辑，点击保存才写入系统。',
    ],
  ];
  const files: Record<string, Uint8Array> = {};
  const put = (name: string, value: string) => {
    files[name] = strToU8(value);
  };
  put(
    '[Content_Types].xml',
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${[1, 2].map((i) => `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
  );
  put(
    '_rels/.rels',
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${relNs}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  );
  put(
    'xl/workbook.xml',
    `<workbook xmlns="${ns}" xmlns:r="${relNs}"><sheets><sheet name="试题" sheetId="1" r:id="rId1"/><sheet name="填写说明" sheetId="2" r:id="rId2"/></sheets></workbook>`,
  );
  put(
    'xl/_rels/workbook.xml.rels',
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${[1, 2].map((i) => `<Relationship Id="rId${i}" Type="${relNs}/worksheet" Target="worksheets/sheet${i}.xml"/>`).join('')}<Relationship Id="rId3" Type="${relNs}/styles" Target="styles.xml"/></Relationships>`,
  );
  put(
    'xl/styles.xml',
    `<styleSheet xmlns="${ns}"><fonts count="2"><font><sz val="11"/><name val="等线"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="等线"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF006BE6"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  );
  put(
    'xl/worksheets/sheet1.xml',
    sheet(data, [26, 12, 65, 10, ...Array(10).fill(28), 16]),
  );
  put('xl/worksheets/sheet2.xml', sheet(instructions, [22, 100]));
  return new Blob([zipSync(files) as BlobPart], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
function elements(node: Document | Element, name: string) {
  return Array.from(node.getElementsByTagName('*')).filter(
    (e) => e.localName === name || e.localName.endsWith(`:${name}`),
  );
}
export function readPaperWorkbook(bytes: Uint8Array): PaperImport {
  if (bytes.length > 10 * 1024 * 1024)
    throw new Error('文件过大，请使用不含图片的试卷模板（10 MB 以内）');
  let expanded = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (entry) => {
        if (
          !/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(
            entry.name,
          )
        )
          return false;
        expanded += entry.originalSize;
        if (expanded > 30 * 1024 * 1024) throw new Error('解压后的表格过大');
        return true;
      },
    });
  } catch {
    throw new Error(
      '无法读取文件，请用 Excel/WPS 重新保存为未加密的 .xlsx 文件',
    );
  }
  const document = (path: string) => {
    if (!files[path]) throw new Error('工作簿结构不完整，请使用下载的模板');
    const source = strFromU8(files[path]);
    if (/<!DOCTYPE|<!ENTITY/i.test(source))
      throw new Error('文件包含不支持的 XML 内容');
    const doc = new DOMParser().parseFromString(source, 'application/xml');
    if (elements(doc, 'parsererror').length)
      throw new Error('工作簿内容损坏，请重新保存');
    return doc;
  };
  const worksheet = elements(document('xl/workbook.xml'), 'sheet').find(
    (s) => s.getAttribute('name') === '试题',
  );
  if (!worksheet) throw new Error('找不到“试题”工作表，请使用下载的模板');
  const relation = elements(
    document('xl/_rels/workbook.xml.rels'),
    'Relationship',
  ).find(
    (r) =>
      r.getAttribute('Id') ===
      (worksheet.getAttributeNS(relNs, 'id') || worksheet.getAttribute('r:id')),
  );
  if (!relation || relation.getAttribute('TargetMode') === 'External')
    throw new Error('试题工作表无效');
  const target = relation.getAttribute('Target') || '';
  const path = target.startsWith('/')
    ? target.slice(1)
    : `xl/${target.replace(/^\.\//, '')}`;
  const doc = document(path);
  if (elements(doc, 'mergeCell').length)
    throw new Error('试题表不能有合并单元格，请取消合并后重试');
  const strings = files['xl/sharedStrings.xml']
    ? elements(document('xl/sharedStrings.xml'), 'si').map((si) =>
        elements(si, 't')
          .map((t) => t.textContent || '')
          .join(''),
      )
    : [];
  const rows = elements(doc, 'row');
  if (rows.length > 5000) throw new Error('表格行数过多，请只保留试题数据');
  const issues: ImportIssue[] = [];
  const grid = rows.map((r, index) => {
    const number = Number(r.getAttribute('r')) || index + 1;
    const values: string[] = [];
    for (const cell of elements(r, 'c')) {
      const letters = cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0] || '';
      const col =
        [...letters].reduce((v, c) => v * 26 + c.charCodeAt(0) - 64, 0) - 1;
      if (col < 0 || col >= paperHeaders.length) continue;
      if (elements(cell, 'f').length)
        issues.push({ row: number, message: '不支持公式，请粘贴为文本或数值' });
      const raw = elements(cell, 'v')[0]?.textContent || '';
      values[col] = (
        cell.getAttribute('t') === 's'
          ? strings[Number(raw)] || ''
          : cell.getAttribute('t') === 'inlineStr'
            ? elements(cell, 't')
                .map((t) => t.textContent || '')
                .join('')
            : raw
      ).trim();
    }
    return { number, values };
  });
  if (!grid[0] || paperHeaders.some((h, i) => grid[0]!.values[i] !== h))
    throw new Error('表头与模板不一致，请保留模板首行及列顺序');
  const result = parsePaperRows(grid.slice(1));
  result.issues.unshift(...issues);
  return result;
}
export function parsePaperRows(
  rows: { number: number; values: string[] }[],
): PaperImport {
  const result: PaperImport = { name: '', questions: [], issues: [], total: 0 };
  for (const { number: row, values: v } of rows) {
    if (!v.some((text) => text?.trim())) continue;
    const issue = (message: string) => result.issues.push({ row, message });
    if (v[0]) {
      if (result.name && result.name !== v[0])
        issue('同一文件只能有一个试卷名称');
      else result.name = v[0];
    }
    const kind = (
      {
        填空: 'blank',
        填空题: 'blank',
        简答: 'short',
        简答题: 'short',
        单选: 'single',
        单选题: 'single',
        多选: 'multiple',
        多选题: 'multiple',
        判断: 'boolean',
        判断题: 'boolean',
      } as Record<string, QuestionKind>
    )[v[1] || ''];
    const q = newQuestion(kind || 'single', Number(v[3]));
    if (!kind) issue('题型需填写单选、多选、判断、填空或简答');
    q.title = v[2] || '';
    if (kind === 'blank' || kind === 'short') {
      if (v.slice(4, 14).some(Boolean)) issue('填空题和简答题的选项列请留空');
      q.answers =
        kind === 'blank'
          ? (v[14] || '').split('|').map((a) => a.trim())
          : [v[14] || ''];
    } else if (kind === 'boolean') {
      if (v.slice(4, 14).some(Boolean))
        issue('判断题的选项列请留空，系统自动生成正确、错误');
      q.answers =
        v[14] === '正确' ? ['true'] : v[14] === '错误' ? ['false'] : [];
    } else {
      const options = v.slice(4, 14);
      const last = options.findLastIndex(Boolean);
      q.options = Array.from({ length: last + 1 }, (_, i) => ({
        id: String.fromCharCode(65 + i),
        text: options[i] || '',
      }));
      q.answers = (v[14] || '')
        .normalize('NFKC')
        .toUpperCase()
        .split(/[,，、;；\s]+/)
        .filter(Boolean);
    }
    questionErrors(q).forEach(issue);
    result.questions.push(q);
    result.total += Number.isFinite(q.points) ? q.points : 0;
  }
  if (!result.name.trim() || result.name.length > 200)
    result.issues.push({ row: 2, message: '请填写试卷名称（不超过200字）' });
  if (!result.questions.length || result.questions.length > 200)
    result.issues.push({ row: 0, message: '试卷需要1～200道题' });
  return result;
}
