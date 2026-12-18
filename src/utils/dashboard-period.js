function currentPeriodJakarta(now = new Date()) {
  const values = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(now);
  return {
    month: Number(values.find((part) => part.type === 'month').value),
    year: Number(values.find((part) => part.type === 'year').value),
  };
}

function toIsoDate(date) {
  return date.toISOString().slice(0, 10);
}

function getMonthWindow(month, year, count = 6) {
  const firstMonth = new Date(Date.UTC(year, month - 1 - (count - 1), 1));
  const endExclusive = new Date(Date.UTC(year, month, 1));
  const periods = [];

  for (let offset = 0; offset < count; offset += 1) {
    const date = new Date(Date.UTC(firstMonth.getUTCFullYear(), firstMonth.getUTCMonth() + offset, 1));
    periods.push({ month: date.getUTCMonth() + 1, year: date.getUTCFullYear() });
  }

  return {
    periods,
    fromDate: toIsoDate(firstMonth),
    toDate: toIsoDate(endExclusive),
  };
}

module.exports = { currentPeriodJakarta, getMonthWindow };
