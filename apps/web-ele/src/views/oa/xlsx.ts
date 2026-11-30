import { openFilePreview } from '#/components/file-preview/open';
export type ExcelCellValue = boolean | null | number | string;

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function escapeXml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function excelColumnReference(index: number) {
  let value = index + 1;
  let reference = '';
  while (value > 0) {
    const remainder = (value - 1) % 26;
    reference = String.fromCharCode(65 + remainder) + reference;
    value = Math.floor((value - 1) / 26);
  }
  return reference;
}

function worksheetCellXml(reference: string, value: ExcelCellValue) {
  if (value === null) return '';
  if (typeof value === 'number') {
    return `<c r="${reference}"><v>${value}</v></c>`;
  }
  if (typeof value === 'boolean') {
    return `<c r="${reference}" t="b"><v>${value ? 1 : 0}</v></c>`;
  }
  return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(
    value,
  )}</t></is></c>`;
}

function worksheetRowXml(cells: ExcelCellValue[], rowIndex: number) {
  const rowNumber = rowIndex + 1;
  const cellsXml = cells
    .map((value, columnIndex) => {
      const reference = `${excelColumnReference(columnIndex)}${rowNumber}`;
      return worksheetCellXml(reference, value);
    })
    .join('');
  return `<row r="${rowNumber}">${cellsXml}</row>`;
}

function worksheetXml(headers: string[], rows: ExcelCellValue[][]) {
  const body = [headers, ...rows]
    .map((cells, rowIndex) => worksheetRowXml(cells, rowIndex))
    .join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`;
}

export function createXlsxBlob(
  sheetName: string,
  headers: string[],
  rows: ExcelCellValue[][],
) {
  const encoder = new TextEncoder();
  const files: { data: Uint8Array; name: string }[] = [
    {
      name: '[Content_Types].xml',
      data: encoder.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
      ),
    },
    {
      name: '_rels/.rels',
      data: encoder.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      ),
    },
    {
      name: 'xl/workbook.xml',
      data: encoder.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${escapeXml(
          sheetName,
        )}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      ),
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: encoder.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
      ),
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      data: encoder.encode(worksheetXml(headers, rows)),
    },
  ];
  return new Blob([createZip(files)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

const zipCrcTable = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  return value >>> 0;
});

function crc32(data: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc = zipCrcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createZip(files: { data: Uint8Array; name: string }[]) {
  const encoder = new TextEncoder();
  const chunks: BlobPart[] = [];
  const centralRecords: {
    crc: number;
    name: Uint8Array;
    offset: number;
    size: number;
  }[] = [];
  const now = new Date();
  const dosTime =
    (now.getHours() << 11) |
    (now.getMinutes() << 5) |
    Math.floor(now.getSeconds() / 2);
  const dosDate =
    ((now.getFullYear() - 1980) << 9) |
    ((now.getMonth() + 1) << 5) |
    now.getDate();
  let offset = 0;

  for (const file of files) {
    const name = encoder.encode(file.name);
    const crc = crc32(file.data);
    const localHeader = new Uint8Array(30 + name.length);
    const view = new DataView(localHeader.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 0x0800, true);
    view.setUint16(8, 0, true);
    view.setUint16(10, dosTime, true);
    view.setUint16(12, dosDate, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, file.data.length, true);
    view.setUint32(22, file.data.length, true);
    view.setUint16(26, name.length, true);
    view.setUint16(28, 0, true);
    localHeader.set(name, 30);
    chunks.push(localHeader, file.data as BlobPart);
    centralRecords.push({ crc, name, offset, size: file.data.length });
    offset += localHeader.length + file.data.length;
  }

  const centralDirectoryOffset = offset;
  for (const record of centralRecords) {
    const centralHeader = new Uint8Array(46 + record.name.length);
    const view = new DataView(centralHeader.buffer);
    view.setUint32(0, 0x02014b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 20, true);
    view.setUint16(8, 0x0800, true);
    view.setUint16(10, 0, true);
    view.setUint16(12, dosTime, true);
    view.setUint16(14, dosDate, true);
    view.setUint32(16, record.crc, true);
    view.setUint32(20, record.size, true);
    view.setUint32(24, record.size, true);
    view.setUint16(28, record.name.length, true);
    view.setUint16(30, 0, true);
    view.setUint16(32, 0, true);
    view.setUint16(34, 0, true);
    view.setUint16(36, 0, true);
    view.setUint32(38, 0, true);
    view.setUint32(42, record.offset, true);
    centralHeader.set(record.name, 46);
    chunks.push(centralHeader);
    offset += centralHeader.length;
  }

  const endRecord = new Uint8Array(22);
  const view = new DataView(endRecord.buffer);
  view.setUint32(0, 0x06054b50, true);
  view.setUint16(4, 0, true);
  view.setUint16(6, 0, true);
  view.setUint16(8, centralRecords.length, true);
  view.setUint16(10, centralRecords.length, true);
  view.setUint32(12, offset - centralDirectoryOffset, true);
  view.setUint32(16, centralDirectoryOffset, true);
  view.setUint16(20, 0, true);
  chunks.push(endRecord);
  return new Blob(chunks, { type: 'application/zip' });
}

function exportDateText() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    '0',
  )}-${String(now.getDate()).padStart(2, '0')}`;
}

export function downloadXlsx(
  sheetName: string,
  baseName: string,
  headers: string[],
  rows: ExcelCellValue[][],
) {
  downloadBlob(
    createXlsxBlob(sheetName, headers, rows),
    `${baseName}-${exportDateText()}.xlsx`,
  );
}

export function previewXlsx(
  sheetName: string,
  baseName: string,
  headers: string[],
  rows: ExcelCellValue[][],
) {
  openFilePreview(`${baseName}.xlsx`, () =>
    createXlsxBlob(sheetName, headers, rows),
  );
}
