import { describe, expect, it } from 'vitest';
import { validateBookingWindow } from '../../src/common/time-rules.js';
import { fromLocal } from '../../src/common/tz.js';
import { makeClock } from '../helpers/clock.js';

function validate({
  date = '2026-12-14',
  start = '08:00',
  end = '09:00',
  dayPartCode = 'MORNING',
  startsAt = fromLocal(date, start),
  endsAt = fromLocal(date, end),
  now = makeClock('2026-12-07T08:00:00+07:00').now(),
} = {}) {
  return validateBookingWindow({ dayPartCode, startsAt, endsAt, now });
}

describe('TC-07: ngày sử dụng cách ngày đặt 7 đến 14 ngày lịch', () => {
  it.each(['2026-12-13', '2026-12-22'])('từ chối ngày %s', (date) => {
    expect(validate({ date })).toEqual({ ok: false, field: 'date', code: 'DATE_OUT_OF_RANGE' });
  });

  it.each(['2026-12-14', '2026-12-21'])('chấp nhận ngày biên %s', (date) => {
    expect(validate({ date })).toEqual({ ok: true });
  });

  it('chỉ so ngày theo giờ Việt Nam, kể cả Chủ nhật', () => {
    expect(validate({ now: makeClock('2026-12-07T23:59:00+07:00').now() })).toEqual({ ok: true });
    expect(validate({
      date: '2026-12-20',
      now: makeClock('2026-12-12T17:00:00Z').now(),
    })).toEqual({ ok: true });
  });
});

describe('TC-06: thời lượng và mốc giờ đặt phòng', () => {
  it('từ chối khoảng dưới một giờ', () => {
    expect(validate({ start: '10:00', end: '10:30' })).toEqual({
      ok: false, field: 'endsAt', code: 'DURATION_TOO_SHORT',
    });
  });

  it.each([
    ['MORNING', '07:30', '08:30'],
    ['MORNING', '10:00', '11:00'],
    ['MORNING', '10:30', '11:30'],
    ['AFTERNOON', '13:00', '14:00'],
    ['AFTERNOON', '16:00', '17:00'],
  ])('chấp nhận %s %s–%s', (dayPartCode, start, end) => {
    expect(validate({ dayPartCode, start, end })).toEqual({ ok: true });
  });

  it.each([
    ['MORNING', '10:30', '11:50', 'endsAt', 'NOT_ON_STEP'],
    ['AFTERNOON', '12:40', '13:40', 'startsAt', 'NOT_ON_STEP'],
    ['AFTERNOON', '12:30', '13:30', 'startsAt', 'OUT_OF_DAY_PART'],
    ['MORNING', '11:00', '12:00', 'endsAt', 'OUT_OF_DAY_PART'],
    ['MORNING', '10:00', '09:00', 'endsAt', 'END_BEFORE_START'],
    ['MORNING', '10:00', '10:00', 'endsAt', 'END_BEFORE_START'],
  ])('kiểm tra %s %s–%s theo thứ tự lỗi', (dayPartCode, start, end, field, code) => {
    expect(validate({ dayPartCode, start, end })).toEqual({ ok: false, field, code });
  });

  it('từ chối hai mốc nằm ở hai ngày địa phương khác nhau', () => {
    expect(validate({ endsAt: fromLocal('2026-12-15', '09:00') })).toEqual({
      ok: false, field: 'endsAt', code: 'OUT_OF_DAY_PART',
    });
  });

  it.each(['2026-12-14T08:00:01+07:00', '2026-12-14T08:00:00.001+07:00'])(
    'từ chối mốc có giây hoặc mili giây khác 0 (%s)',
    (value) => {
      expect(validate({ startsAt: new Date(value) })).toEqual({
        ok: false, field: 'startsAt', code: 'NOT_ON_STEP',
      });
    },
  );
});
