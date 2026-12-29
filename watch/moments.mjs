// Moments to look at after a build: what the watch would know at that time
const day = { YEAR: 2026, MONTH: 12, DAY: 28, DAY_OF_WEEK_S: 'seg.', HEART_RATE: 72, BATTERY_PERCENT: 80, BATTERY_CHARGING_STATUS: false, STEP_PERCENT: 40, 'WEATHER.IS_AVAILABLE': true, 'WEATHER.CONDITION': 1, STEPS: '4.210' };
const at = (hour, minute, second = 30, more = {}) => ({ ...day, HOUR_0_23: hour, MINUTE: minute, SECOND: second, MILLISECOND: 500, ...more });
export const MOMENTS = {
  smirk: at(11, 9, 52), gaze_right: at(11, 9, 14), gaze_left: at(11, 9, 46), blink: at(11, 9, 3, { MILLISECOND: 100 }), poke: at(10, 24, 30, { TAP: 0.5 }), brush: at(20, 28, 30, { DIGITS: 'brush' }), always_on_brush: at(18, 40, 0, { AMBIENT: true, DIGITS: 'brush' }), oneui: at(14, 37, 30, { DIGITS: 'oneui' }), figtree: at(14, 37, 30, { DIGITS: 'figtree' }), lexend: at(14, 37, 30, { DIGITS: 'lexend' }), digits: at(20, 56, 30), poked: at(10, 24, 30, { TAP: 1.2 }),
  rain_blink: at(18, 40, 3, { 'WEATHER.CONDITION': 6, MILLISECOND: 100 }), rain_gaze: at(18, 40, 14, { 'WEATHER.CONDITION': 6 }), coffee_blink: at(7, 15, 3, { MILLISECOND: 100 }), coffee_gaze: at(7, 15, 14),
  awake: at(1, 37, 5), asleep: at(4, 2, 20), coffee: at(7, 15, 50), focused: at(9, 41), curious: at(10, 24, 11), lunch: at(12, 30, 57), smug: at(13, 54, 8), thinking: at(14, 48, 44), glance: at(15, 5, 48), eyeroll: at(16, 20), laughing: at(17, 33, 10), dinner: at(20, 28, 55), cat: at(21, 16, 0), bed: at(22, 50, 38),
  racing: at(18, 40, 12, { HEART_RATE: 151 }), low: at(18, 40, 12, { BATTERY_PERCENT: 9 }), charging: at(18, 40, 12, { BATTERY_PERCENT: 9, BATTERY_CHARGING_STATUS: true }), rain: at(18, 40, 12, { 'WEATHER.CONDITION': 6 }), goal: at(18, 10, 12, { STEP_PERCENT: 100 }), newyear: at(23, 58, 12, { DAY: 31, DAY_OF_WEEK_S: 'qui.' }),
  always_on: at(18, 40, 0, { AMBIENT: true })
};
// The same with her hair down, and the hijab back in Ramadan
for (const name of ['smirk', 'blink', 'gaze_left', 'poke', 'poked', 'always_on', 'awake', 'asleep', 'coffee', 'rain', 'cat', 'newyear', 'curious', 'racing', 'laughing', 'low']) MOMENTS[`loose_${name}`] = { ...MOMENTS[name], HAIR: 'loose' };
MOMENTS.loose_ramadan = { ...MOMENTS.smirk, HAIR: 'loose', YEAR: 2027, MONTH: 2, DAY: 20 };
