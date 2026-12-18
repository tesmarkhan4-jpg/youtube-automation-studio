/**
 * Generates ready-to-post high-engagement YouTube Community Polls tailored to emotional healing & calm nights.
 */
export function getWeeklyCommunityPolls(snapshot = null) {
  const videos = (snapshot?.videos || []).filter((v) => v.privacyStatus === 'public');
  const latestLong = videos.find((v) => Number(v.durationSeconds || 0) >= 600);
  const latestShort = videos.find((v) => Number(v.durationSeconds || 0) > 0 && Number(v.durationSeconds || 0) <= 180);

  const handle = snapshot?.channel?.customUrl || '@quiet-heart-healing';
  const longLink = latestLong
    ? `https://youtu.be/${latestLong.id} (${latestLong.title})`
    : `https://www.youtube.com/${handle}`;
  const shortLink = latestShort
    ? `https://youtu.be/${latestShort.id} (${latestShort.title})`
    : `https://www.youtube.com/${handle}/shorts`;

  return [
    {
      id: 'poll-night-check',
      title: 'Evening Heart Check-In (Highest Comment & Vote Magnet)',
      question: 'Be honest tonight, what has your heart been carrying silently this week?',
      options: [
        'Broken trust or relationship hurt',
        'Overthinking that keeps me awake',
        'Exhausted trying to stay strong for everyone',
        'Feeling calmer slowly, healing step by step',
      ],
      firstCommentToPin: `Whichever one you tapped, you do not have to carry tonight alone. Listen to our latest calming session here while you rest: ${longLink}`,
    },
    {
      id: 'poll-sleep-sound',
      title: 'Tonight Mix Vote (Drives Traffic to 30-Min Long-Form)',
      question: 'What helps quiet your mind fastest right before you fall asleep?',
      options: [
        'Spoken comforting words + soft rain',
        'Gentle rain on a window + solo piano',
        'Warm ocean waves under dark screen',
        'Slow 10-minute breath & meditation calm',
      ],
      firstCommentToPin: `Play tonight's calming rain and piano mix right here: ${longLink}`,
    },
    {
      id: 'poll-loyalty-reminder',
      title: 'Emotional Affirmation Poll (High Share & Save Rate)',
      question: 'Which reminder did you need to hear the most today?',
      options: [
        'It was never my fault',
        'I am still more than enough',
        'Better days and quiet peace are ahead',
        'My loyalty was a gift, not a flaw',
      ],
      firstCommentToPin: `Watch this 25-second reminder whenever tonight feels heavy: ${shortLink}`,
    },
    {
      id: 'poll-timezone',
      title: 'Global Late-Night Check-In (Sparks Fast Two-Way Replies)',
      question: 'What time is it where you are scrolling right now?',
      options: [
        'Late night (trying to fall asleep)',
        'Morning (needing a calm start)',
        'Afternoon (deep work or quiet focus)',
        'Wide awake at 3 AM overthinking',
      ],
      firstCommentToPin: `If you voted late night or 3 AM, press play and let your shoulders drop here: ${longLink}`,
    },
  ];
}
