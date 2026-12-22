/**
 * Data-Backed Peak Viral Publish Scheduler for Both YouTube Channels:
 * - ch1 (Quiet Heart Healing): 77% US views -> US Lunch, Evening Wind-Down & Late-Night Emotional peaks.
 * - ch2 (Quiet Signal): Staggered US/UK Morning, Afternoon & Evening Essay peaks so both channels grow cleanly.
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

export const CH2_VIRAL_SLOTS_UTC = {
  short: [
    {
      hour: 14,
      minute: 30,
      label: '14:30 UTC (9:30 AM EST / 2:30 PM UK Morning Peak)',
    },
    {
      hour: 20,
      minute: 30,
      label: '20:30 UTC (3:30 PM EST / 8:30 PM UK Afternoon Peak)',
    },
  ],
  long: [
    {
      hour: 22,
      minute: 30,
      label: '22:30 UTC (5:30 PM EST / 10:30 PM UK Evening Essay Peak)',
    },
  ],
};

/**
 * Returns the earliest upcoming peak viral UTC publish slot that is at least `minLeadMinutes` ahead
 * so YouTube finishes HD processing, caption indexing, and classification before premiere.
 */
export function getNextViralPublishUtc(
  format = 'short',
  nowDate = new Date(),
  minLeadMinutes = 25,
  channelKey = 'ch1'
) {
  const fmt = format === 'long' ? 'long' : 'short';
  const slotMap = channelKey === 'ch2' ? CH2_VIRAL_SLOTS_UTC : VIRAL_SLOTS_UTC;
  const slots = slotMap[fmt];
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
    nextShort: getNextViralPublishUtc('short', new Date(), 25, 'ch1'),
    nextLong: getNextViralPublishUtc('long', new Date(), 25, 'ch1'),
    ch2Schedule: {
      audienceFocus: 'Staggered US/UK Morning, Afternoon & Evening Essay Peaks',
      shortSlots: CH2_VIRAL_SLOTS_UTC.short.map((s) => s.label),
      longSlots: CH2_VIRAL_SLOTS_UTC.long.map((s) => s.label),
      nextShort: getNextViralPublishUtc('short', new Date(), 25, 'ch2'),
      nextLong: getNextViralPublishUtc('long', new Date(), 25, 'ch2'),
    },
  };
}
