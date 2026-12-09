/**
 * Curated 14-day topic rotation pools and female voice rotation for Daily Voice Comfort Shorts.
 * Zero em-dashes, zero en-dashes, policy-safe emotional comfort focused on heartbreak & calm.
 */

export const AUTO_VOICE_ROTATION = ['Sulafat', 'Achernar', 'Aoede', 'Vindemiatrix'];

export const VOICE_SHORTS_TRACKS = {
  'heartbreak-women': {
    id: 'heartbreak-women',
    label: 'Heartbreak & Betrayal Comfort (Women)',
    description: '14 unique daily scripts speaking directly to women healing from husband betrayal, infidelity, and silent grief.',
    topics: [
      {
        day: 1,
        label: 'Betrayal Was Never Your Fault',
        topic: 'healing words for women hurt by husband betrayal and cheating',
      },
      {
        day: 2,
        label: 'When He Broke Your Trust',
        topic: 'comforting words when your husband cheated and you gave your whole heart',
      },
      {
        day: 3,
        label: 'Silent Tears at Night',
        topic: 'late night emotional comfort for a wife crying over husband infidelity',
      },
      {
        day: 4,
        label: 'Remembering Your Worth',
        topic: 'rebuilding self worth for women after marriage betrayal and lies',
      },
      {
        day: 5,
        label: 'Loyalty Reflects You, Not Him',
        topic: 'healing message for faithful wife heartbroken by unfaithful husband',
      },
      {
        day: 6,
        label: 'Stop Blaming Yourself Tonight',
        topic: 'why a cheating husband choice is never your fault healing for women',
      },
      {
        day: 7,
        label: 'Feeling Unseen in Marriage',
        topic: 'gentle words for a lonely wife feeling abandoned in marriage',
      },
      {
        day: 8,
        label: 'When Someone Took You for Granted',
        topic: 'soft reassuring voice for women hurt by a spouse who took love for granted',
      },
      {
        day: 9,
        label: 'Letting Go of What Broke You',
        topic: 'letting go of betrayal trauma painful memories calming female voice',
      },
      {
        day: 10,
        label: 'When Love Turned Into Ache',
        topic: 'healing a broken heart after marriage trust was shattered comfort words',
      },
      {
        day: 11,
        label: 'Morning Strength After Heartbreak',
        topic: 'quiet morning encouragement for women healing from infidelity pain',
      },
      {
        day: 12,
        label: 'You Deserved Honest Love',
        topic: 'soft sisterly reminder for betrayed women you deserved honesty and loyalty',
      },
      {
        day: 13,
        label: 'Breathing Through Betrayal Grief',
        topic: 'calming female voice help through betrayal grief and broken heart',
      },
      {
        day: 14,
        label: 'Your Heart Will Feel Safe Again',
        topic: 'hopeful healing words for women after divorce or husband betrayal',
      },
    ],
  },
  'all-emotional-calm': {
    id: 'all-emotional-calm',
    label: 'All Emotional Comfort & Night Calm',
    description: '14 unique topics rotating heartbreak comfort, late-night overthinking relief, and deep sleep reassurance.',
    topics: [
      {
        day: 1,
        label: 'Betrayal Was Never Your Fault',
        topic: 'healing words for women hurt by husband betrayal and cheating',
      },
      {
        day: 2,
        label: 'Stop Overthinking Tonight',
        topic: 'gentle human voice to calm late night overthinking and heavy heart',
      },
      {
        day: 3,
        label: 'Crying After Broken Trust',
        topic: 'comforting words when someone you loved broke your trust deeply',
      },
      {
        day: 4,
        label: 'Drop Your Shoulders and Rest',
        topic: 'soft late night voice for stress relief and quiet breathing sleep',
      },
      {
        day: 5,
        label: 'When Your Husband Chose Lies',
        topic: 'healing encouragement for wives carrying pain from cheating and lies',
      },
      {
        day: 6,
        label: 'When You Feel Not Good Enough',
        topic: 'reassuring spoken words for anyone feeling unworthy after heartbreak',
      },
      {
        day: 7,
        label: 'Heavy Chest & Rain Calm',
        topic: 'soothing guided calm voice over evening rain for emotional relief',
      },
      {
        day: 8,
        label: 'Loving Deeply Was Never a Flaw',
        topic: 'comfort for loyal women hurting from infidelity or emotional neglect',
      },
      {
        day: 9,
        label: 'Letting Today Go Before Sleep',
        topic: 'soft whisper guided breathing for deep sleep and emotional peace',
      },
      {
        day: 10,
        label: 'Healing Quietly in Private',
        topic: 'words for women crying quietly alone after marriage betrayal',
      },
      {
        day: 11,
        label: 'No Need to Fix Everything Tonight',
        topic: 'calming human reminder for anxious mind and lonely nights',
      },
      {
        day: 12,
        label: 'Walking Forward With Soft Strength',
        topic: 'gentle healing encouragement for rebuilding life after divorce',
      },
      {
        day: 13,
        label: 'Pain Comfort & Slow Breathing',
        topic: 'soothing soft female voice for physical tension and stress comfort',
      },
      {
        day: 14,
        label: 'You Are Worthy of Faithful Love',
        topic: 'heart touching reassurance for women recovering from betrayal trauma',
      },
    ],
  },
};

export function resolveVoiceShortSlot({ track = 'heartbreak-women', voiceName = 'Sulafat', slotIndex = 0 }) {
  const trackObj = VOICE_SHORTS_TRACKS[track] || VOICE_SHORTS_TRACKS['heartbreak-women'];
  const pool = trackObj.topics;
  const idx = ((Number(slotIndex) || 0) % pool.length + pool.length) % pool.length;
  const item = pool[idx];
  const resolvedVoice =
    voiceName === 'auto'
      ? AUTO_VOICE_ROTATION[idx % AUTO_VOICE_ROTATION.length]
      : voiceName || 'Sulafat';

  return {
    track: trackObj,
    slotIndex: idx,
    totalSlots: pool.length,
    item,
    resolvedVoice,
  };
}
