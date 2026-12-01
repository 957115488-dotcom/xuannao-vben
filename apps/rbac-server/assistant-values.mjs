// Payroll APIs store money in integer cents; conversational forms use yuan, like the page editors.
const salaryKeys = new Set([
  'baseSalary',
  'allowance',
  'performanceBase',
  'bonus',
  'deduction',
  'adjustment',
  'socialInsurance',
  'housingFund',
  'tax',
  'grossPay',
  'netPay',
  'total',
  'amount',
]);
export function assistantValues(dataset, value) {
  if (!dataset.startsWith('payroll.') && dataset !== 'oa.employee-changes')
    return value;
  const convert = (input) => {
    if (Array.isArray(input)) return input.map((item) => convert(item));
    if (input && typeof input === 'object')
      return Object.fromEntries(
        Object.entries(input).map(([key, item]) => [
          key,
          salaryKeys.has(key) && typeof item === 'number'
            ? item / 100
            : convert(item),
        ]),
      );
    return input;
  };
  return convert(value);
}
