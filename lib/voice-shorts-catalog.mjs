/**
 * Curated 14-day topic rotation pools and female voice rotation for Daily Voice Comfort Shorts.
 * Zero em-dashes, zero en-dashes, policy-safe emotional comfort focused on heartbreak & calm.
 */

export const AUTO_VOICE_ROTATION = ['Sulafat', 'Achernar', 'Aoede', 'Vindemiatrix'];

export const VOICE_SHORTS_TRACKS = {
  'heartbreak-women': {
    id: 'heartbreak-women',
    label: 'Women Healing, Betrayal, Divorce & Stress Comfort',
    description: '14 unique daily direct-talk scripts comforting women through husband betrayal, divorce grief, overthinking, mental stress, and feeling tired from life.',
    topics: [
      {
        day: 1,
        label: 'Betrayal Was Never Your Fault',
        topic: 'healing words for women hurt by husband betrayal and cheating',
      },
      {
        day: 2,
        label: 'Starting Over After Divorce',
        topic: 'comforting direct talk for divorced women feeling lonely and rebuilding life',
      },
      {
        day: 3,
        label: 'Tired From Being Strong for Everyone',
        topic: 'warm healing voice for women tired from life and carrying heavy stress alone',
      },
      {
        day: 4,
        label: '2 AM Overthinking & Mental Stress',
        topic: 'calming female voice talking directly to women with overthinking and mental stress at night',
      },
      {
        day: 5,
        label: 'When He Cheated & Broke Your Trust',
        topic: 'comforting words when your husband cheated and you gave your whole heart',
      },
      {
        day: 6,
        label: 'Silent Tears When the House Gets Quiet',
        topic: 'late night emotional comfort for a wife crying over husband infidelity',
      },
      {
        day: 7,
        label: 'Remembering Your Worth After Lies',
        topic: 'rebuilding self worth for women after marriage betrayal and lies',
      },
      {
        day: 8,
        label: 'Feeling Unseen in Marriage',
        topic: 'gentle words for a lonely wife feeling abandoned and unseen in marriage',
      },
      {
        day: 9,
        label: 'I Am Right Here With You Tonight',
        topic: 'direct caring female voice reassuring exhausted heartbroken women you are not alone',
      },
      {
        day: 10,
        label: 'Exhausted Mind & Quiet Rest',
        topic: 'soft healing words for mental stress burnout anxiety and tired women needing rest',
      },
      {
        day: 11,
        label: 'Healing After Divorce Grief',
        topic: 'gentle hope and motivation for women healing after divorce and broken marriage',
      },
      {
        day: 12,
        label: 'You Deserved Honest, Safe Love',
        topic: 'soft sisterly reminder for betrayed women you deserved honesty and loyalty',
      },
      {
        day: 13,
        label: 'Letting Go of What Broke You',
        topic: 'letting go of betrayal trauma painful memories calming female voice',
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
