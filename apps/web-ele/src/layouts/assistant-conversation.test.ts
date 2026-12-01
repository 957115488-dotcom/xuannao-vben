import { describe, expect, it } from 'vitest';

import {
  conversationCommand,
  describeCustomer,
} from './assistant-conversation';

describe('assistant conversational customer intake', () => {
  it('only treats explicit standalone confirmation as a save command', () => {
    for (const text of ['确认保存', '确认录入。', ' 保存！ ', '录入'])
      expect(conversationCommand(text)).toBe('save');
    for (const text of [
      '不要确认保存',
      '确认保存前先把电话改一下',
      '客户说“确认保存”',
      '不要保存，电话还没确认',
      '保存到公海',
      '录入到我的客户里',
    ])
      expect(conversationCommand(text)).toBe('message');
    expect(conversationCommand('不要保存')).toBe('cancel');
    expect(conversationCommand('核对并重试')).toBe('retry');
  });
  it('asks for missing required information without inventing data', () => {
    const result = describeCustomer({
      region: '苏州',
      contactPhone: '13800138000',
    });
    expect(result).toContain('还缺客户名称');
    expect(result).toContain('联系人怎么称呼');
    expect(result).not.toContain('确认录入公海吗');
    expect(result).not.toContain('行业：');
    expect(
      describeCustomer({ name: '客户甲', contactPhone: '13800138000' }),
    ).toContain('联系人怎么称呼');
  });
  it('summarizes known fields and asks for conversational confirmation', () => {
    const result = describeCustomer({ name: '客户甲', region: '上海' });
    expect(result).toContain('客户名称：客户甲');
    expect(result).toContain('地区：上海');
    expect(result).toContain('回复“确认保存”');
    expect(result).not.toContain('已保存');
  });
  it('keeps ownership visible and skips another confirmation for explicit intake', () => {
    const draft = { name: '客户甲', destination: 'mine' };
    expect(describeCustomer(draft)).toContain('归属：我的客户（由你负责）');
    expect(describeCustomer(draft)).not.toContain('公海');
    expect(describeCustomer(draft, true)).toContain('正在录入');
    expect(describeCustomer(draft, true)).not.toContain('回复“确认保存”');
  });
  it('shows supplied archive fields with a missing-information question instead of confirming early', () => {
    const message = describeCustomer(
      {
        name: '客户甲',
        address: '杭州',
        website: 'https://example.com',
        taxNo: '用户提供的登记号码',
      },
      false,
      '请补充联系人姓名。',
    );
    expect(message).toContain('公司地址：杭州');
    expect(message).toContain('企业网站：https://example.com');
    expect(message).toContain('统一社会信用代码：用户提供的登记号码');
    expect(message).toContain('请补充联系人姓名');
    expect(message).not.toContain('确认录入');
  });
});
