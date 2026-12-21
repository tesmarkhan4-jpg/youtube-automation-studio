/**
 * Data-Backed Peak Viral Publish Scheduler for Quiet Heart Healing.
 * Based on live YouTube Analytics: ~77% US views (879 US vs 260 PK).
 * Slots target US Lunch, US Evening Wind-Down, and US Late-Night Emotional peaks while staying friendly for UK & PK.
 */

export const VIRAL_SLOTS_UTC = {
  short: [
    {
      hour: 17,
      minute: 0,
      label: '17:00 UTC (12:00 PM EST / 5:00 PM UK / 10:00 PM PK)',
    },
    {
      hour: 2,
      minute: 30,
      label: '02:30 UTC (9:30 PM EST / 6:30 PM PST Late-Night Peak)',
    },
  ],
  long: [
    {
      hour: 0,
      minute: 30,
      label: '00:30 UTC (7:30 PM EST / 4:30 PM PST Evening Wind-Down Peak)',
    },
  ],
};

/**
 * Returns the earliest upcoming peak viral UTC publish slot that is at least `minLeadMinutes` ahead
 * so YouTube finishes HD processing, caption indexing, and classification before premiere.
 */
export function getNextViralPublishUtc(format = 'short', nowDate = new Date(), minLeadMinutes = 25) {
  const fmt = format === 'long' ? 'long' : 'short';
  const slots = VIRAL_SLOTS_UTC[fmt];
  const nowMs = nowDate instanceof Date ? nowDate.getTime() : Date.parse(nowDate);
  const minMs = nowMs + Math.max(0, Number(minLeadMinutes || 0)) * 60_000;

  let best = null;
  for (let dayOffset = 0; dayOffset <= 2; dayOffset++) {
    for (const slot of slots) {
      const d = new Date(nowMs);
      d.setUTCHours(slot.hour, slot.minute, 0, 0);
      d.setUTCDate(d.getUTCDate() + dayOffset);
      const tMs = d.getTime();
      if (tMs >= minMs && (!best || tMs < best.tMs)) {
        best = { tMs, publishAtIso: d.toISOString(), slotLabel: slot.label };
      }
    }
  }

  return {
    publishAtIso: best.publishAtIso,
    slotLabel: best.slotLabel,
    minutesUntilPublish: Math.max(1, Math.round((best.tMs - nowMs) / 60_000)),
  };
}

export function getViralScheduleSummary() {
  return {
    audienceFocus: '77% US Peak Windows (plus UK & PK evening overlap)',
    shortSlots: VIRAL_SLOTS_UTC.short.map((s) => s.label),
    longSlots: VIRAL_SLOTS_UTC.long.map((s) => s.label),
    nextShort: getNextViralPublishUtc('short'),
    nextLong: getNextViralPublishUtc('long'),
  };
}
