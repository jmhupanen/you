interface ClockReading {
  hour: number;
  isSummerTime: boolean;
  timeString: string;
  dateString: string;
  timeZoneName: string;
}

export function createClock(timeZone: string, locale: string): (now: Date) => ClockReading {
  let parts: Intl.DateTimeFormat;
  try {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone, year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23',
    });
  } catch {
    // REST Countries can return a UTC offset instead of an IANA zone.
    return createClock(Intl.DateTimeFormat().resolvedOptions().timeZone, locale);
  }

  const time = new Intl.DateTimeFormat(locale, { timeZone, timeStyle: 'medium' });
  const date = new Intl.DateTimeFormat(locale, { timeZone, dateStyle: 'full' });
  const zone = new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: 'long' });

  function localParts(now: Date) {
    const p = Object.fromEntries(parts.formatToParts(now).map(({ type, value }) => [type, Number(value)]));
    const local = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    return { year: p.year, hour: p.hour, offset: Math.round((local - now.getTime()) / 60000) };
  }

  // Each formatter belongs to one timezone. Only the current year's baseline is needed.
  let cachedYear: number | undefined;
  let standardOffset = 0;
  return (now: Date) => {
    const { year, hour, offset } = localParts(now);
    if (year !== cachedYear) {
      const january = localParts(new Date(Date.UTC(year, 0, 1))).offset;
      const july = localParts(new Date(Date.UTC(year, 6, 1))).offset;
      standardOffset = Math.min(january, july);
      cachedYear = year;
    }
    return {
      hour,
      isSummerTime: offset > standardOffset,
      timeString: time.format(now),
      dateString: date.format(now),
      timeZoneName: zone.formatToParts(now).find(part => part.type === 'timeZoneName')?.value ?? timeZone,
    };
  };
}
