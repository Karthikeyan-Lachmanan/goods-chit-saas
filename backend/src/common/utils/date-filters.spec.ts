import { resolveDateRange, zonedDayStart } from './date-filters';

describe('resolveDateRange', () => {
  it('month & year -> that calendar month', () => {
    expect(resolveDateRange({ month: 2, year: 2028 })).toEqual({ gte: '2028-02-01', lt: '2028-03-01' });
    expect(resolveDateRange({ month: 12, year: 2027 })).toEqual({ gte: '2027-12-01', lt: '2028-01-01' });
  });
  it('year only -> whole year', () => {
    expect(resolveDateRange({ year: 2027 })).toEqual({ gte: '2027-01-01', lt: '2028-01-01' });
  });
  it('from/to is inclusive of the end date', () => {
    expect(resolveDateRange({ from: '2027-03-10', to: '2027-03-12' })).toEqual({ gte: '2027-03-10', lt: '2027-03-13' });
  });
  it('combines filters as an intersection', () => {
    expect(resolveDateRange({ month: 3, year: 2027, from: '2027-03-15' })).toEqual({ gte: '2027-03-15', lt: '2027-04-01' });
  });
  it('requires a year with a month, and returns null without filters', () => {
    expect(() => resolveDateRange({ month: 3 })).toThrow();
    expect(resolveDateRange({})).toBeNull();
  });
});

describe('zonedDayStart', () => {
  it('converts a local day start to the UTC instant', () => {
    expect(zonedDayStart('2027-03-01', 'Asia/Kolkata').toISOString()).toBe('2027-02-28T18:30:00.000Z');
    expect(zonedDayStart('2027-03-01', 'UTC').toISOString()).toBe('2027-03-01T00:00:00.000Z');
    expect(zonedDayStart('2027-07-01', 'America/New_York').toISOString()).toBe('2027-07-01T04:00:00.000Z');
  });
});
