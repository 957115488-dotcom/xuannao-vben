export function compareText(valueA: unknown, valueB: unknown) {
  const textA = String(valueA ?? '');
  const textB = String(valueB ?? '');
  return textA.localeCompare(textB, 'zh-CN', {
    numeric: true,
    sensitivity: 'base',
  });
}
