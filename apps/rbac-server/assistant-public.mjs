import { isPlaceholder } from './assistant-quality.mjs';

const customerFields = [
  'name',
  'industry',
  'region',
  'customerSource',
  'phone',
  'email',
  'address',
  'website',
  'taxNo',
  'customerCode',
  'notes',
  'contactName',
  'contactPhone',
  'contactPosition',
  'contactEmail',
  'contactRole',
];
// A new enterprise must not inherit the previous draft's private/contact fields.
export function separateCustomerDraft(previous, supplied, message) {
  const next = { ...supplied };
  if (
    !previous ||
    previous.name === supplied.name ||
    (!previous.name && !/新客户|另[一录]|换一家|另一家/u.test(message))
  )
    return next;
  for (const field of customerFields) {
    const value = next[field];
    if (
      field !== 'name' &&
      value &&
      value === previous[field] &&
      !message.includes(value)
    )
      next[field] = '';
  }
  return next;
}
export const publicCustomerTool = {
  type: 'function',
  function: {
    name: 'lookup_customer_public_info',
    description:
      '查找用户明确提供的企业公开资料，补充行业、地区、公司地址、企业官网、统一社会信用代码、企业电话和邮箱；不会保存。不检索个人联系方式、内部需求或业务记录。公开资料补充后需用户核对。',
    strict: true,
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['companyName', 'region', 'destination', 'customer'],
      properties: {
        companyName: { type: 'string' },
        region: { type: 'string', description: '用户已提供的地区；未知为空。' },
        destination: { type: 'string', enum: ['mine', 'pool', 'unspecified'] },
        customer: {
          type: 'object',
          additionalProperties: false,
          required: customerFields,
          properties: Object.fromEntries(
            customerFields.map((field) => [
              field,
              {
                type: 'string',
                description: '保留用户已明确提供的客户信息；未知为空，不推测。',
              },
            ]),
          ),
        },
      },
    },
  },
};
export const publicProfileSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['matched', 'question', 'fields'],
  properties: {
    matched: {
      type: 'boolean',
      description:
        '是否可靠确认与用户提供的企业是同一主体；同名或疑似主体为false。',
    },
    question: {
      type: 'string',
      description:
        '主体不明或资料缺失时向用户提出一个合并的简短问题；完整时为空。',
    },
    fields: {
      type: 'array',
      maxItems: 7,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['field', 'value', 'sourceUrl', 'sourceTitle'],
        properties: {
          field: {
            type: 'string',
            enum: [
              'industry',
              'region',
              'phone',
              'email',
              'address',
              'website',
              'taxNo',
            ],
          },
          value: { type: 'string' },
          sourceUrl: { type: 'string' },
          sourceTitle: { type: 'string' },
        },
      },
    },
  },
};
export function safePublicUrl(value) {
  try {
    const url = new URL(value);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[)/i.test(
        url.hostname,
      )
    )
      return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}
export function publicProfile(data, content) {
  const sources = new Set(
    (data.output || [])
      .filter((item) => item.type === 'web_search_call')
      .flatMap((item) => item.action?.sources || [])
      .map((source) => safePublicUrl(source.url))
      .filter(Boolean),
  );
  for (const item of data.output || [])
    for (const part of item.content || [])
      for (const citation of part.annotations || []) {
        if (citation.type === 'url_citation' && safePublicUrl(citation.url))
          sources.add(safePublicUrl(citation.url));
      }
  const parsed = JSON.parse(content);
  if (
    typeof parsed?.matched !== 'boolean' ||
    typeof parsed.question !== 'string' ||
    parsed.question.length > 1000 ||
    !Array.isArray(parsed.fields) ||
    parsed.fields.length > 7
  )
    throw new Error('Invalid public profile');
  const fields = parsed.matched
    ? parsed.fields
        .filter(
          (item) =>
            [
              'industry',
              'region',
              'phone',
              'email',
              'address',
              'website',
              'taxNo',
            ].includes(item.field) &&
            typeof item.value === 'string' &&
            item.value.trim() &&
            !isPlaceholder(item.value) &&
            item.value.length <= 200 &&
            typeof item.sourceTitle === 'string' &&
            item.sourceTitle.length <= 200 &&
            sources.has(safePublicUrl(item.sourceUrl)),
        )
        .map((item) => ({ ...item, sourceUrl: safePublicUrl(item.sourceUrl) }))
    : [];
  return { matched: parsed.matched, question: parsed.question, fields };
}
