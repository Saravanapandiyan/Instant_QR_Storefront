"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isPlainDate = exports.businessTimeZone = void 0;
exports.zoneOffsetMinutes = zoneOffsetMinutes;
exports.localDateString = localDateString;
exports.startOfLocalDay = startOfLocalDay;
exports.endOfLocalDayExclusive = endOfLocalDayExclusive;
const businessTimeZone = () => process.env.APP_TIMEZONE || 'Asia/Kolkata';
exports.businessTimeZone = businessTimeZone;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
function zoneOffsetMinutes(instant, timeZone) {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
    }).formatToParts(instant);
    const get = (type) => Number(parts.find((p) => p.type === type)?.value);
    const wall = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
    return Math.round((wall - Math.floor(instant.getTime() / 1000) * 1000) / 60000);
}
function localDateString(instant, timeZone) {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
}
function startOfLocalDay(date, timeZone) {
    const m = DATE_RE.exec(date);
    if (!m)
        return null;
    const guess = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (Number.isNaN(guess))
        return null;
    let result = guess - zoneOffsetMinutes(new Date(guess), timeZone) * 60000;
    result = guess - zoneOffsetMinutes(new Date(result), timeZone) * 60000;
    return new Date(result);
}
function endOfLocalDayExclusive(date, timeZone) {
    const m = DATE_RE.exec(date);
    if (!m)
        return null;
    const next = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1));
    return startOfLocalDay(next.toISOString().slice(0, 10), timeZone);
}
const isPlainDate = (value) => DATE_RE.test(value);
exports.isPlainDate = isPlainDate;
//# sourceMappingURL=business-time.js.map