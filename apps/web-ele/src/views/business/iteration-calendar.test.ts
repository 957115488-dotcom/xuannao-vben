import {describe, expect, it} from 'vitest';
import {calendarDate, calendarDay, calendarLayout, calendarSpan, isoWeek, iterationPeriod, monday} from './iteration-calendar';

describe('weekly iteration calendar', () => {
  it('packs consecutive iterations together and separates inclusive date overlaps', () => {
    const rows = [
      {id:'next',startDate:'2026-12-07',dueDate:'2026-12-13'},
      {id:'overlap',startDate:'2026-12-06',dueDate:'2026-12-08'},
      {id:'first',startDate:'2026-11-30',dueDate:'2026-12-06'},
      {id:'later',startDate:'2026-12-09',dueDate:'2026-12-10'},
    ];
    expect(calendarLayout(rows,calendarDay('2026-11-30')!,28).map(({row,lane})=>[row.id,lane])).toEqual([
      ['first',0],['overlap',1],['next',0],['later',1],
    ]);
    expect(rows[0]?.id).toBe('next');
  });
  it('lays out every visible iteration, including clipped periods and more than one page', () => {
    const rows=Array.from({length:25},(_,i)=>({id:String(i),startDate:'2026-11-01',dueDate:'2026-12-20'}));
    const result=calendarLayout([...rows,{id:'invalid',startDate:'***',dueDate:'2026-12-01'},{id:'outside',startDate:'2027-02-01',dueDate:'2027-02-02'}],calendarDay('2026-11-30')!,7);
    expect(result).toHaveLength(25);
    expect(new Set(result.map(item=>item.lane)).size).toBe(25);
    expect(result.every(item=>item.span.before&&item.span.after&&item.span.width===100)).toBe(true);
  });
  it('covers all three weeks including the last Sunday', () => {
    const start=calendarDay('2026-11-30')!;
    const span=calendarSpan({startDate:'2026-11-30',dueDate:'2026-12-20'},start,56)!;
    expect(span).toEqual({left:0,width:37.5,before:false,after:false,days:21});
    expect(calendarSpan({startDate:'2026-12-02',dueDate:'2026-12-02'},start,7)?.width).toBeCloseTo(100/7);
  });
  it('clips both window edges without changing the actual duration', () => {
    const start=calendarDay('2026-11-30')!;
    expect(calendarSpan({startDate:'2026-11-01',dueDate:'2027-03-01'},start,56)).toMatchObject({left:0,width:100,before:true,after:true});
    expect(calendarSpan({startDate:'2026-11-01',dueDate:'2026-11-29'},start,56)).toBeUndefined();
    expect(calendarSpan({startDate:'2027-01-25',dueDate:'2027-02-01'},start,56)).toBeUndefined();
    expect(calendarSpan({startDate:'2026-11-29',dueDate:'2026-11-30'},start,7)?.width).toBeCloseTo(100/7);
  });
  it('handles ISO week years, leap days and Sunday week alignment', () => {
    expect(isoWeek(calendarDay('2027-01-01')!)).toEqual({year:2026,week:53});
    expect(isoWeek(calendarDay('2027-01-04')!)).toEqual({year:2027,week:1});
    expect(calendarDate(monday(calendarDay('2026-12-06')!))).toBe('2026-11-30');
    expect(calendarSpan({startDate:'2028-02-28',dueDate:'2028-03-01'},calendarDay('2028-02-28')!,7)?.days).toBe(3);
  });
  it('never places missing, masked or invalid dates on the calendar', () => {
    for(const startDate of [undefined,'***','2026-02-30','2026-13-01','bad']) expect(iterationPeriod({startDate,dueDate:'2026-12-01'})).toBeUndefined();
    expect(iterationPeriod({startDate:'2026-12-02',dueDate:'2026-12-01'})).toBeUndefined();
  });
});
