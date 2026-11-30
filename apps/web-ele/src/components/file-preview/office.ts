import { unzipSync, strFromU8 } from 'fflate';

export type PreviewBlock = {
  text?: string;
  rows?: string[][];
  rowNumbers?: number[];
  image?: string;
};
export type PreviewSection = {
  name: string;
  blocks: PreviewBlock[];
  truncated?: boolean;
};
const local = (node: Element | Attr) =>
  node.localName.split(':').at(-1)!.toLowerCase();
const elements = (node: Element | Document, name: string) =>
  [...node.querySelectorAll('*')].filter(
    (e) => local(e) === name.toLowerCase(),
  );
const text = (node: Element | Document, name = 't') =>
  elements(node, name)
    .map((e) => e.textContent || '')
    .join('');
function xml(bytes?: Uint8Array) {
  const document = new DOMParser().parseFromString(
    bytes ? strFromU8(bytes) : '<empty/>',
    'application/xml',
  );
  if (document.getElementsByTagName('parsererror').length)
    throw new Error('文件内容已损坏，无法预览');
  return document;
}
function path(base: string, relative: string) {
  if (/^[a-z]+:|^\/\//i.test(relative)) return '';
  const parts = relative.startsWith('/') ? [] : base.split('/').slice(0, -1);
  for (const piece of relative.split('/')) {
    if (piece === '..') parts.pop();
    else if (piece && piece !== '.') parts.push(piece);
  }
  return parts.join('/');
}
export function parseOffice(
  bytes: Uint8Array,
  extension: string,
  imageUrl: (blob: Blob) => string,
): PreviewSection[] {
  let expanded = 0,
    count = 0;
  const files = unzipSync(bytes, {
    filter: (entry) => {
      expanded += entry.originalSize;
      count++;
      if (expanded > 100 * 1024 * 1024 || count > 5000)
        throw new Error('文件内容过大，请下载后查看');
      return /\.(xml|rels|png|jpe?g|gif|webp)$/i.test(entry.name);
    },
  });
  const relationships = (file: string) => {
    const i = file.lastIndexOf('/');
    const rel = xml(
      files[`${file.slice(0, i)}/_rels/${file.slice(i + 1)}.rels`],
    );
    return new Map(
      elements(rel, 'Relationship')
        .filter((e) => e.getAttribute('TargetMode') !== 'External')
        .map((e) => [
          e.getAttribute('Id')!,
          path(file, e.getAttribute('Target') || ''),
        ]),
    );
  };
  const images = (
    node: Element | Document,
    rels: Map<string, string>,
  ): PreviewBlock[] =>
    elements(node, 'blip').flatMap((blip) => {
      const id = [...blip.attributes].find((a) => local(a) === 'embed')?.value;
      const target = rels.get(id || '') || '',
        data = files[target];
      const ext = target.split('.').pop()?.toLowerCase();
      const mime = (
        {
          png: 'image/png',
          jpg: 'image/jpeg',
          jpeg: 'image/jpeg',
          gif: 'image/gif',
          webp: 'image/webp',
        } as Record<string, string>
      )[ext || ''];
      return data && mime
        ? [
            {
              image: imageUrl(new Blob([new Uint8Array(data)], { type: mime })),
            },
          ]
        : [];
    });
  if (extension === 'docx') {
    if (!files['word/document.xml']) throw new Error('不是有效的 Word 文档');
    const doc = xml(files['word/document.xml']),
      rels = relationships('word/document.xml');
    const body = elements(doc, 'body')[0];
    const blocks = [...(body?.children || [])].flatMap((node) => {
      if (local(node) === 'tbl')
        return [
          {
            rows: elements(node, 'tr').map((row) =>
              [...row.children]
                .filter((e) => local(e) === 'tc')
                .map((cell) =>
                  elements(cell, 'p')
                    .map((p) => text(p))
                    .join('\n'),
                ),
            ),
          },
          ...images(node, rels),
        ];
      return [{ text: text(node) }, ...images(node, rels)];
    });
    return [{ name: '文档内容', blocks }];
  }
  if (extension === 'pptx') {
    const rels = relationships('ppt/presentation.xml');
    const presentation = xml(files['ppt/presentation.xml']);
    const slides = elements(presentation, 'sldId')
      .map((e) =>
        rels.get(
          [...e.attributes].find(
            (a) => local(a) === 'id' && (a.prefix || a.name.includes(':')),
          )?.value || '',
        ),
      )
      .filter((s): s is string => !!s);
    if (!slides.length) throw new Error('不是有效的演示文稿');
    return slides.map((file, i) => {
      const slide = xml(files[file]);
      return {
        name: `第 ${i + 1} 页`,
        blocks: [
          ...elements(slide, 'p')
            .map((p) => ({ text: text(p) }))
            .filter((p) => p.text),
          ...images(slide, relationships(file)),
        ],
      };
    });
  }
  if (extension !== 'xlsx' || !files['xl/workbook.xml'])
    throw new Error('不是有效的 Excel 工作簿');
  const shared = elements(xml(files['xl/sharedStrings.xml']), 'si').map((si) =>
    text(si),
  );
  const styles = xml(files['xl/styles.xml']);
  const formats = new Map(
    elements(styles, 'numFmt').map((e) => [
      e.getAttribute('numFmtId'),
      e.getAttribute('formatCode') || '',
    ]),
  );
  const xfs = [...(elements(styles, 'cellXfs')[0]?.children || [])];
  const rels = relationships('xl/workbook.xml');
  const workbook = xml(files['xl/workbook.xml']);
  const epoch = ['1', 'true'].includes(
    elements(workbook, 'workbookPr')[0]?.getAttribute('date1904') || '',
  )
    ? Date.UTC(1904, 0, 1)
    : Date.UTC(1899, 11, 30);
  return elements(workbook, 'sheet').map((sheet) => {
    const rid =
      [...sheet.attributes].find((a) => local(a) === 'id')?.value || '';
    const doc = xml(files[rels.get(rid) || '']);
    let truncated = false;
    const rows: string[][] = [];
    const rowNumbers: number[] = [];
    for (const row of elements(doc, 'row')) {
      if (rows.length >= 1000) {
        truncated = true;
        break;
      }
      const cells: string[] = [];
      for (const cell of elements(row, 'c')) {
        const ref = cell.getAttribute('r') || '';
        const col =
          [...(ref.match(/^[A-Z]+/)?.[0] || 'A')].reduce(
            (n, c) => n * 26 + c.charCodeAt(0) - 64,
            0,
          ) - 1;
        if (col >= 50) {
          truncated = true;
          continue;
        }
        let value = elements(cell, 'v')[0]?.textContent || '';
        const type = cell.getAttribute('t');
        if (type === 's') value = shared[Number(value)] || '';
        else if (type === 'inlineStr') value = text(cell);
        else if (type === 'b') value = value === '1' ? 'TRUE' : 'FALSE';
        else if (value && Number.isFinite(Number(value))) {
          const formatId =
            xfs[Number(cell.getAttribute('s') || 0)]?.getAttribute(
              'numFmtId',
            ) || '0';
          const format = formats.get(formatId) || '';
          if (
            (Number(formatId) >= 14 && Number(formatId) <= 22) ||
            /[ymdhis]/i.test(format.replace(/"[^"]*"|\[[^\]]*\]/g, ''))
          ) {
            const date = new Date(epoch + Number(value) * 86400000);
            if (!Number.isNaN(date.getTime()))
              value = date
                .toISOString()
                .replace('T', ' ')
                .replace(/\.000Z$/, '')
                .replace(/ 00:00:00$/, '');
          } else if (['9', '10'].includes(formatId) || format.includes('%'))
            value = `${(Number(value) * 100).toFixed(formatId === '9' ? 0 : 2)}%`;
        }
        if (!value && elements(cell, 'f')[0]?.textContent)
          value = `=${elements(cell, 'f')[0]!.textContent}`;
        cells[col] = value;
      }
      rows.push(Array.from({ length: cells.length }, (_, i) => cells[i] || ''));
      rowNumbers.push(Number(row.getAttribute('r')) || rows.length);
    }
    return {
      name: sheet.getAttribute('name') || '工作表',
      blocks: [{ rows, rowNumbers }],
      truncated,
    };
  });
}
