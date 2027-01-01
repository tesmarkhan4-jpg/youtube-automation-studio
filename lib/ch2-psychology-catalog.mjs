import { getDataRoot, readCloudJson, writeCloudJson } from './cloud-state.mjs';
import { sanitizeText } from './sanitizer.mjs';
import { getMyChannel, youtubeApi } from '../youtube-client.mjs';
import { popNextTrendIdea } from './trend-outlier-hunter.mjs';

/**
 * Curated High-Interest Viral Topics & Human-Style Visual Queries for Channel #2:
 * Quiet Signal (Human Psychology, Body Language, Social Intelligence & Quiet Confidence).
 * Zero AI buzzwords, zero em/en-dashes, conversational human tone.
 */

export const CH2_VOICES = [
  { id: 'Enceladus', label: 'Enceladus (Warm Natural Male - Documentary/Psychology)' },
  { id: 'Aoede', label: 'Aoede (Sharp, Engaging Female Storyteller)' },
  { id: 'Sulafat', label: 'Sulafat (Deep, Calm Conversational Female)' },
  { id: 'Charon', label: 'Charon (Low, Grounded Male Narrator)' },
];

export const CH2_PSYCHOLOGY_TOPICS = [
  // === 22 PROVEN 20x-100x OUTLIER SHORT TOPICS (22-24s, FAST 6-CUT PACING) ===
  {
    id: 'ignore-compliments',
    cluster: 'power-dynamics',
    title: 'Why Powerful People Ignore Your Compliments',
    topic: 'psychology why powerful confident people ignore compliments power dynamics',
    format: 'short',
    duration: 23,
    visualQueries: ['confident man suit portrait', 'boardroom window city night', 'calm eye contact moody', 'luxury watch desk closeup', 'city skyline evening walk', 'chess king shadow', 'executive listening calm', 'quiet rooftop sunset'],
  },
  {
    id: 'secretly-dislikes',
    cluster: 'body-language',
    title: 'The Biggest Sign Someone Secretly Dislikes You',
    topic: 'biggest subtle body language sign someone secretly dislikes you psychology',
    format: 'short',
    duration: 23,
    visualQueries: ['two people talking cafe serious', 'looking sideways moody portrait', 'office meeting tension', 'fake smile closeup', 'walking away city night', 'rainy glass window reflection', 'shadow corridor walk', 'quiet coffee table'],
  },
  {
    id: 'confidence-vs-competence',
    cluster: 'quiet-power',
    title: 'Never Confuse Confidence With Competence',
    topic: 'psychology never confuse loud confidence with real competence',
    format: 'short',
    duration: 22,
    visualQueries: ['calm man reading office', 'confident speaker stage shadow', 'chess player focus closeup', 'architect sketching desk', 'modern glass building dusk', 'city crosswalk motion blur', 'portrait sunlight serious', 'quiet library study'],
  },
  {
    id: 'ask-twice-fine',
    cluster: 'emotional-intelligence',
    title: 'Ask Twice: Why I Am Fine Is Rarely Fine',
    topic: 'emotional intelligence ask twice why saying im fine hides real feelings',
    format: 'short',
    duration: 23,
    visualQueries: ['person looking out rainy window', 'quiet conversation coffee shop', 'hand on shoulder comfort', 'dim lamp evening room', 'alone bench park dusk', 'train window night lights', 'calm face golden hour', 'ocean tide twilight'],
  },
  {
    id: '3-weak-words',
    cluster: 'power-dynamics',
    title: '3 Words That Instantly Make You Sound Weak',
    topic: '3 words that make you sound weak in conversations power dynamics',
    format: 'short',
    duration: 22,
    visualQueries: ['business meeting speaking office', 'microphone podcast dark studio', 'confident portrait black shirt', 'handshake corridor sunlight', 'writing notes desk lamp', 'walking tailored coat city', 'eye contact conversation', 'city night bokeh'],
  },
  {
    id: 'not-coldness-healing',
    cluster: 'high-value-boundaries',
    title: 'It Is Not Coldness, It Is Self Respect',
    topic: 'psychology it is not coldness it is healthy boundaries and self respect',
    format: 'short',
    duration: 23,
    visualQueries: ['calm woman window morning light', 'solo walk quiet boulevard', 'mountain ridge sunrise mist', 'closing notebook desk', 'coffee cup balcony quiet', 'still lake reflection dawn', 'confident coat walk autumn', 'ocean horizon calm'],
  },
  {
    id: 'connection-breaks',
    cluster: 'emotional-intelligence',
    title: 'The Moment a Connection Silently Breaks',
    topic: 'psychology the exact moment a relationship connection silently breaks',
    format: 'short',
    duration: 23,
    visualQueries: ['two empty chairs cafe', 'phone face down night table', 'raindrops windshield night', 'couple silhouette distance dusk', 'quiet hallway shadows', 'autumn leaves street evening', 'window reflection night city', 'calm sea sunset'],
  },
  {
    id: 'weaponize-kindness',
    cluster: 'dark-psychology-defense',
    title: 'People Weaponize Your Kindness When You Take It Back',
    topic: 'psychology why people call you cold when you stop letting them use you',
    format: 'short',
    duration: 23,
    visualQueries: ['serious portrait dark light', 'walking alone night bridge', 'chess board endgame dark', 'setting boundaries phone down', 'rain city street neon', 'foggy forest trail dawn', 'coffee cup table shadow', 'quiet rooftop view'],
  },
  {
    id: 'dangerous-text',
    cluster: 'emotional-intelligence',
    title: 'The Most Dangerous Text You Can Send Someone',
    topic: 'communication psychology the most dangerous text message to send',
    format: 'short',
    duration: 22,
    visualQueries: ['typing phone dark room', 'phone glow night desk', 'city subway blur evening', 'staring ceiling night', 'coffee shop window rain', 'setting phone face down', 'watch macro dark', 'street lights reflection'],
  },
  {
    id: 'happiest-after-60',
    cluster: 'life-wisdom',
    title: 'The Happiest People After 60 All Know This One Rule',
    topic: 'life wisdom psychology what the happiest people after 60 do differently',
    format: 'short',
    duration: 24,
    visualQueries: ['older man smiling morning light', 'elderly couple walking park sunrise', 'quiet porch coffee sunrise', 'reading book warm lamp', 'golden autumn park bench', 'calm ocean sunset waves', 'peaceful mountain cabin', 'smiling senior portrait'],
  },
  {
    id: 'lessons-getting-older',
    cluster: 'life-wisdom',
    title: '5 Life Lessons That Matter More as You Get Older',
    topic: 'life lessons wisdom that matter more as you get older psychology',
    format: 'short',
    duration: 24,
    visualQueries: ['distinguished senior portrait window', 'vintage watch closeup sunlight', 'writing journal morning coffee', 'walking quiet pine trail', 'sunset river reflection', 'library wooden shelves warm', 'calm lake mist dawn', 'city skyline twilight'],
  },
  {
    id: 'smart-vs-wise',
    cluster: 'life-wisdom',
    title: 'The Difference Between Smart and Truly Wise',
    topic: 'psychology the real difference between being smart and being wise',
    format: 'short',
    duration: 23,
    visualQueries: ['chess game elderly hands', 'quiet study desk lamp', 'wise man thinking window', 'open book pages wind', 'calm ocean horizon dawn', 'lantern evening street', 'mountain peak clouds', 'portrait natural light'],
  },
  {
    id: 'verbal-attacks',
    cluster: 'power-dynamics',
    title: 'How to Handle Verbal Attacks Without Raising Your Voice',
    topic: 'psychology how to handle verbal attacks and disrespect calmly',
    format: 'short',
    duration: 23,
    visualQueries: ['calm man listening serious', 'dark office glass corridor', 'steady eye contact portrait', 'stormy sea waves rocks', 'tailored suit city walk', 'deep breath outdoors dusk', 'clock ticking closeup', 'evening bridge quiet'],
  },
  {
    id: 'silence-destroys-manipulator',
    cluster: 'dark-psychology-defense',
    title: 'Why Your Silence Destroys a Manipulator',
    topic: 'dark psychology defense why your silence beats arguing with manipulators',
    format: 'short',
    duration: 22,
    visualQueries: ['silhouette window night blinds', 'chess piece dark wood', 'calm expression moody light', 'empty modern hallway', 'rain hitting dark glass', 'walking away quiet street', 'ocean dark calm waves', 'watch second hand macro'],
  },
  {
    id: 'never-answer-how-are-you',
    cluster: 'power-dynamics',
    title: 'Never Answer How Are You Like This',
    topic: 'communication psychology why you should never answer how are you automatically',
    format: 'short',
    duration: 22,
    visualQueries: ['handshake office lobby morning', 'two professionals cafe talk', 'elevator glass reflection', 'smiling confident portrait', 'city crosswalk daytime', 'meeting room table', 'pouring black coffee', 'sunlit street walk'],
  },
  {
    id: 'too-special-warning',
    cluster: 'dark-psychology-defense',
    title: 'When Someone Makes You Feel Too Special Too Fast',
    topic: 'psychology red flag when someone makes you feel too special too fast',
    format: 'short',
    duration: 23,
    visualQueries: ['candle flame shadow dark', 'neon rain puddle night', 'two people dinner bokeh', 'phone screen glowing night', 'mirror reflection moody', 'empty restaurant table', 'train window night blur', 'foggy street lamp'],
  },
  {
    id: 'stop-pleasing-everyone',
    cluster: 'high-value-boundaries',
    title: 'Want Real Peace? Stop Trying to Please Everyone',
    topic: 'psychology stop people pleasing to find real peace and respect',
    format: 'short',
    duration: 23,
    visualQueries: ['walking alone sunrise beach', 'closing laptop desk relief', 'breathing morning window', 'mountain path solo hike', 'calm lake golden hour', 'coffee quiet balcony', 'forest sunlight trees', 'open road horizon'],
  },
  {
    id: 'manipulators-back-off',
    cluster: 'dark-psychology-defense',
    title: '3 Psychology Tricks That Make Manipulators Back Off Instantly',
    topic: '3 calm psychology tricks that make manipulators back off immediately',
    format: 'short',
    duration: 24,
    visualQueries: ['chess queen dark board', 'serious portrait shadow', 'calm talk coffee table', 'office doorway glass', 'rain night city street', 'man nodding calm office', 'empty park bench dusk', 'steady eye contact dark'],
  },
  {
    id: 'mistake-uneasy',
    cluster: 'body-language',
    title: 'The One Mistake That Makes People Uneasy Around You',
    topic: 'body language mistake that silently makes people uneasy around you',
    format: 'short',
    duration: 23,
    visualQueries: ['crossed arms office meeting', 'awkward silence cafe table', 'close up eyes portrait', 'crowded room evening blur', 'walking subway corridor', 'nervous hands table closeup', 'window shadow light', 'city street dusk'],
  },
  {
    id: 'stop-explaining-listen',
    cluster: 'high-value-boundaries',
    title: 'Stop Explaining Yourself to People Who Refuse to Listen',
    topic: 'psychology stop explaining yourself to people determined to misunderstand you',
    format: 'short',
    duration: 22,
    visualQueries: ['person walking away calm', 'door closing softly light', 'empty coffee bar dusk', 'train departing station', 'ocean cliff wind sunset', 'notebook closing wood desk', 'bridge railing evening', 'quiet morning street'],
  },
  {
    id: 'one-sentence-ruins',
    cluster: 'emotional-intelligence',
    title: 'The One Sentence That Quietly Destroys Any Relationship',
    topic: 'relationship psychology one sentence that silently ruins trust and respect',
    format: 'short',
    duration: 23,
    visualQueries: ['couple silence dinner table', 'raindrops glass evening', 'empty bench autumn park', 'dim bedroom lamp night', 'walking apart street', 'clock bedside dark', 'quiet cafe window', 'dusk clouds lake'],
  },
  {
    id: 'leave-conversation-class',
    cluster: 'power-dynamics',
    title: 'How to Leave Any Conversation With Instant Respect',
    topic: 'social skills psychology polite way to exit any conversation with respect',
    format: 'short',
    duration: 22,
    visualQueries: ['confident exit office lobby', 'smiling nod evening event', 'tailored jacket walking street', 'warm cafe interior', 'city rooftop twilight', 'handshake goodbye modern', 'evening street lights', 'calm portrait golden hour'],
  },

  // === 30 SHORT-FORM VIRAL TOPICS (5 CLUSTERS) ===
  // Cluster 1: quiet-power
  {
    id: 'quiet-people',
    cluster: 'quiet-power',
    title: 'Why Quiet People Notice Everything (And Say Nothing)',
    topic: 'psychology of why quiet observant people notice everything and stay calm',
    format: 'short',
    duration: 27,
    visualQueries: ['person thinking window night', 'city night walking alone', 'eye contact portrait moody', 'coffee shop notebook thinking', 'chess strategy closeup', 'rainy city street lights', 'man in suit walking', 'silhouette sunset ocean'],
  },
  {
    id: 'plans-private',
    cluster: 'quiet-power',
    title: 'Why Smart People Keep Their Plans Private',
    topic: 'psychology of keeping your goals and plans private until they happen',
    format: 'short',
    duration: 27,
    visualQueries: ['writing notebook desk lamp', 'early morning city street', 'person working laptop cafe', 'empty road sunrise', 'man looking out train window', 'calm lake mist morning', 'architecture minimalist dark', 'person walking bridge'],
  },
  {
    id: 'quiet-confidence',
    cluster: 'quiet-power',
    title: 'Why Real Confidence Looks Quiet, Not Loud',
    topic: 'difference between quiet confidence and loud insecurity psychology',
    format: 'short',
    duration: 27,
    visualQueries: ['calm portrait sunlight', 'man tailored coat city', 'quiet art gallery walk', 'ocean cliff calm wind', 'reading book evening lamp', 'chess player thinking', 'city rooftop sunset', 'calm forest sunlight'],
  },
  {
    id: 'silence-power',
    cluster: 'quiet-power',
    title: 'The 3 Second Silence Rule That Commands Respect',
    topic: 'psychology of pausing in silence before answering in conversation',
    format: 'short',
    duration: 26,
    visualQueries: ['executive thinking window', 'modern office glass evening', 'clock hands closeup', 'confident portrait dark', 'coffee cup table morning', 'rain window city', 'walking hallway shadow', 'quiet rooftop view'],
  },
  {
    id: 'never-overshare',
    cluster: 'quiet-power',
    title: 'Why People Who Overshare Lose Respect Fast',
    topic: 'psychology of why oversharing personal life hurts respect and trust',
    format: 'short',
    duration: 27,
    visualQueries: ['two people talking cafe', 'person looking away window', 'evening street lights', 'closing journal desk', 'walking alone coat', 'raindrops glass night', 'shadow portrait profile', 'empty bench dusk'],
  },
  {
    id: 'calm-energy-shift',
    cluster: 'quiet-power',
    title: 'How Staying Unbothered Changes Every Room You Enter',
    topic: 'psychology of staying unbothered and holding calm presence around others',
    format: 'short',
    duration: 28,
    visualQueries: ['person entering bright room', 'calm ocean waves rocks', 'tailored suit city walk', 'morning coffee window', 'mountain ridge clouds', 'library aisle sunlight', 'sunset horizon quiet', 'slow walk boulevard'],
  },

  // Cluster 2: body-language
  {
    id: 'respect-signs',
    cluster: 'body-language',
    title: '3 Subtle Signs Someone Respects You Instantly',
    topic: '3 subtle body language signs someone respects you instantly psychology',
    format: 'short',
    duration: 26,
    visualQueries: ['business conversation office', 'confident person walking city', 'eye contact portrait', 'handshake meeting modern', 'coffee table conversation', 'city skyline dusk', 'person listening attentively', 'calm ocean horizon'],
  },
  {
    id: 'body-language-trust',
    cluster: 'body-language',
    title: '4 Body Language Habits That Build Instant Trust',
    topic: '4 simple body language habits that make people trust and listen to you',
    format: 'short',
    duration: 28,
    visualQueries: ['two people talking cafe', 'confident speaker portrait', 'walking city morning', 'smiling eye contact', 'desk meeting notebook', 'calm park bench talk', 'sunlight office window', 'hand gesture conversation'],
  },
  {
    id: 'read-a-room',
    cluster: 'body-language',
    title: 'How to Read Any Room in Under 10 Seconds',
    topic: 'social intelligence skill how to read people and read a room fast',
    format: 'short',
    duration: 27,
    visualQueries: ['crowded cafe blurred', 'observing city street', 'office meeting room', 'eye contact closeup', 'restaurant evening light', 'airport people walking', 'portrait thinking dark', 'subway platform night'],
  },
  {
    id: 'feet-direction-tell',
    cluster: 'body-language',
    title: 'What Someone Feet Reveal When They Talk to You',
    topic: 'body language secret feet direction reveals if someone wants to leave',
    format: 'short',
    duration: 26,
    visualQueries: ['walking shoes pavement', 'cafe people legs table', 'business shoes lobby', 'crowded station floor', 'city sidewalk steps', 'two people standing talk', 'evening crosswalk walk', 'shadow footsteps street'],
  },
  {
    id: 'eye-contact-secret',
    cluster: 'body-language',
    title: 'Why Holding Eye Contact 1 Second Longer Works',
    topic: 'psychology of steady eye contact and first impression authority',
    format: 'short',
    duration: 26,
    visualQueries: ['close up eyes portrait', 'focused person looking camera', 'evening window reflection', 'conversation coffee shop', 'dramatic light portrait', 'city bokeh lights night', 'office talk window', 'calm face golden hour'],
  },
  {
    id: 'fake-smile-tell',
    cluster: 'body-language',
    title: 'How to Spot a Fake Smile in Half a Second',
    topic: 'micro expressions body language how to tell a fake smile from a real smile',
    format: 'short',
    duration: 27,
    visualQueries: ['woman smiling eyes portrait', 'man smiling coffee shop', 'evening dinner conversation', 'candid laugh friends', 'office chat closeup', 'city night face light', 'sunlight portrait candid', 'reflection glass window'],
  },

  // Cluster 3: dark-psychology-defense
  {
    id: 'true-intentions',
    cluster: 'dark-psychology-defense',
    title: '3 Questions That Reveal Someone True Intentions',
    topic: '3 simple questions that reveal someone true intentions in conversation',
    format: 'short',
    duration: 27,
    visualQueries: ['two people coffee shop', 'chess pieces dark wood', 'portrait shadow light', 'city evening street', 'listening conversation', 'rainy window reflection', 'clock ticking closeup', 'walking night lights'],
  },
  {
    id: 'spot-manipulation',
    cluster: 'dark-psychology-defense',
    title: '3 Early Signs Someone Is Quietly Manipulating You',
    topic: 'dark psychology defense 3 signs someone is manipulating you emotionally',
    format: 'short',
    duration: 28,
    visualQueries: ['chess board shadow', 'dark hallway perspective', 'person thinking night desk', 'foggy bridge morning', 'mirror portrait moody', 'city rain windshield', 'phone light dark room', 'silhouette window blind'],
  },
  {
    id: 'backhanded-compliment',
    cluster: 'dark-psychology-defense',
    title: 'How to Respond Calmly to a Backhanded Compliment',
    topic: 'psychology tricks to handle backhanded compliments with calm confidence',
    format: 'short',
    duration: 27,
    visualQueries: ['dinner table conversation', 'calm listener portrait', 'coffee cup hands closeup', 'modern office corridor', 'evening city rooftop', 'man nodding calm talk', 'sunglasses street walk', 'quiet cafe window'],
  },
  {
    id: 'jealous-friend-signs',
    cluster: 'dark-psychology-defense',
    title: '3 Signs a Friend Is Secretly Competing With You',
    topic: 'psychology signs someone close is secretly jealous or competing with you',
    format: 'short',
    duration: 28,
    visualQueries: ['two friends coffee silence', 'looking sideways portrait', 'city street blur evening', 'empty chair table', 'rain window reflections', 'shadow corridor walk', 'notebook pen desk', 'dusk skyline quiet'],
  },
  {
    id: 'guilt-trip-defense',
    cluster: 'dark-psychology-defense',
    title: 'How to Shut Down a Guilt Trip in One Sentence',
    topic: 'psychology of stopping guilt tripping without starting an argument',
    format: 'short',
    duration: 27,
    visualQueries: ['person setting phone down', 'calm face breathing window', 'walking park path morning', 'closed laptop desk', 'ocean tide shoreline', 'empty cafe table light', 'bridge railing sunset', 'quiet room shadows'],
  },
  {
    id: 'love-bombing-truth',
    cluster: 'dark-psychology-defense',
    title: 'Why Too Much Attention Too Fast Is a Warning Sign',
    topic: 'psychology of love bombing and why sudden intensity fades fast',
    format: 'short',
    duration: 28,
    visualQueries: ['messages phone glow night', 'city neon rain street', 'couple silhouette dusk', 'candle flame flickering', 'empty restaurant booth', 'train window lights', 'reflection puddle night', 'autumn street evening'],
  },

  // Cluster 4: high-value-boundaries
  {
    id: 'too-available',
    cluster: 'high-value-boundaries',
    title: 'Why Being Too Available Makes People Value You Less',
    topic: 'human behavior truth why being too available lowers your perceived value',
    format: 'short',
    duration: 27,
    visualQueries: ['phone screen night cafe', 'person walking away street', 'lonely bench autumn park', 'city subway blur', 'coffee cup empty table', 'window rain night', 'silhouette standing cliff', 'watch closeup time'],
  },
  {
    id: 'walking-away-power',
    cluster: 'high-value-boundaries',
    title: 'The Quiet Power of Walking Away Without Explaining',
    topic: 'psychology of walking away calmly without arguing or over explaining',
    format: 'short',
    duration: 28,
    visualQueries: ['person walking empty street', 'train departing station', 'calm sea sunset', 'door closing softly', 'mountain trail mist', 'city bridge night', 'jacket walking autumn', 'quiet sunrise beach'],
  },
  {
    id: 'saying-no-respect',
    cluster: 'high-value-boundaries',
    title: 'Why Saying No Once Earns More Respect Than Ten Yeses',
    topic: 'psychology of boundaries why saying no raises respect instantly',
    format: 'short',
    duration: 26,
    visualQueries: ['writing planner morning desk', 'firm calm portrait', 'empty office window', 'coffee mug sunrise', 'walking city crosswalk', 'mountain path solo', 'closing book table', 'sunset rooftops calm'],
  },
  {
    id: 'stop-chasing-people',
    cluster: 'high-value-boundaries',
    title: 'What Happens When You Stop Texting People First',
    topic: 'human behavior lesson when you stop chasing and texting people first',
    format: 'short',
    duration: 27,
    visualQueries: ['phone face down wood table', 'night city skyline', 'quiet balcony tea', 'reading book lamp', 'walking dog dusk', 'raindrops roof edge', 'empty coffee bar', 'sunrise horizon sea'],
  },
  {
    id: 'low-effort-people',
    cluster: 'high-value-boundaries',
    title: 'Why You Should Match Effort, Never Chase Potential',
    topic: 'relationship psychology matching effort instead of chasing potential',
    format: 'short',
    duration: 27,
    visualQueries: ['watch dial macro', 'two chairs empty balcony', 'man walking coat rain', 'sunset road horizon', 'coffee pour morning', 'city window night', 'still lake morning', 'journal pen desk'],
  },
  {
    id: 'respect-test',
    cluster: 'high-value-boundaries',
    title: 'Watch How People Treat Waiters and Quiet Strangers',
    topic: 'social psychology what how someone treats strangers reveals about character',
    format: 'short',
    duration: 26,
    visualQueries: ['cafe barista pouring coffee', 'restaurant table warm light', 'city street people polite', 'bakery counter morning', 'subway doors opening', 'rainy cafe window', 'evening sidewalk walk', 'hands serving tea'],
  },

  // Cluster 5: focus-emotional-control
  {
    id: 'stay-calm-provoked',
    cluster: 'focus-emotional-control',
    title: 'The Psychology of Staying Calm When Provoked',
    topic: 'how to stay calm and control your emotions when someone tries to provoke you',
    format: 'short',
    duration: 28,
    visualQueries: ['calm man looking city', 'ocean waves crashing rocks', 'person breathing window', 'chess game thinking', 'mountain peak clouds', 'city night traffic blur', 'quiet library reading', 'sunset silhouette person'],
  },
  {
    id: 'stop-overthinking-30s',
    cluster: 'focus-emotional-control',
    title: 'How to Stop Overthinking in 30 Seconds',
    topic: 'practical psychology trick to stop overthinking fast and reset your mind',
    format: 'short',
    duration: 26,
    visualQueries: ['person staring window rain', 'walking forest path morning', 'cold water splash hands', 'night sky stars mountain', 'deep breath nature sunset', 'quiet room sunlight', 'city lights night bokeh', 'waves shoreline dusk'],
  },
  {
    id: 'dopamine-trap-scroll',
    cluster: 'focus-emotional-control',
    title: 'Why Your Phone Kills Focus Even When You Are Not Using It',
    topic: 'psychology of phone distraction brain fog and reclaiming deep focus',
    format: 'short',
    duration: 28,
    visualQueries: ['scrolling phone dark bed', 'empty clean desk laptop', 'notebook pen coffee morning', 'walking sunlight trees', 'library study quiet', 'alarm clock sunrise', 'eyes tired screen', 'calm morning stretch'],
  },
  {
    id: 'rule-of-anger',
    cluster: 'focus-emotional-control',
    title: 'Why Losing Your Temper Always Hands Over Control',
    topic: 'emotional control psychology why staying calm gives you the advantage',
    format: 'short',
    duration: 27,
    visualQueries: ['calm lake reflection', 'traffic lights night rain', 'boxing gloves quiet gym', 'man deep breath outdoors', 'city skyscraper dusk', 'chess king closeup', 'wind tall grass field', 'morning fog forest'],
  },
  {
    id: 'first-5-seconds-habit',
    cluster: 'focus-emotional-control',
    title: 'The First 5 Seconds Rule That Stops Procrastination',
    topic: 'behavioral psychology trick to beat procrastination and start hard tasks',
    format: 'short',
    duration: 26,
    visualQueries: ['typing laptop morning desk', 'timer clock desk closeup', 'tying running shoes morning', 'sunrise office window', 'writing checklist paper', 'walking briskly street', 'turning pages book', 'pour black coffee'],
  },
  {
    id: 'alone-vs-lonely',
    cluster: 'focus-emotional-control',
    title: 'Why High Performers Secretly Enjoy Being Alone',
    topic: 'psychology of solitude why enjoying your own company builds clarity',
    format: 'short',
    duration: 27,
    visualQueries: ['solo traveler train window', 'coffee morning balcony', 'mountain cabin sunrise', 'walking empty beach dusk', 'reading cafe corner', 'writing desk evening lamp', 'city rooftop night quiet', 'forest trail sunlight'],
  },

  // === 10 LONG-FORM BEHAVIORAL ESSAYS (4-MIN / 240s FOR 4,000 WATCH HOURS) ===
  {
    id: 'essay-why-people-judge',
    cluster: 'dark-psychology-defense',
    title: 'The Real Reason People Judge Others So Quickly',
    topic: 'human psychology why people judge others fast and what it reveals about them',
    format: 'long',
    duration: 240,
    visualQueries: ['city crowd timelapse', 'mirror reflection portrait', 'cafe people talking', 'walking urban street', 'night lights traffic', 'person reading notebook', 'sunset city skyline', 'quiet lake dusk'],
  },
  {
    id: 'essay-quiet-authority',
    cluster: 'quiet-power',
    title: 'How Quiet People Gain More Respect Than Loud Talkers',
    topic: 'psychology breakdown why quiet composed people gain authority and respect',
    format: 'long',
    duration: 240,
    visualQueries: ['modern boardroom window', 'chess match dramatic', 'tailored suit street walk', 'quiet library architecture', 'calm ocean horizon', 'coffee shop notebook', 'city dusk skyline', 'thoughtful portrait window'],
  },
  {
    id: 'essay-reading-body-language',
    cluster: 'body-language',
    title: 'How to Read Anyone Through Small Everyday Clues',
    topic: 'complete guide to reading subtle body language and vocal cues accurately',
    format: 'long',
    duration: 240,
    visualQueries: ['people talking cafe wide', 'eye contact closeup moody', 'hands gesturing meeting', 'train commuters evening', 'office conversation glass', 'city crosswalk aerial', 'restaurant warm bokeh', 'portrait shadow light'],
  },
  {
    id: 'essay-emotional-control',
    cluster: 'focus-emotional-control',
    title: 'How to Master Emotional Control Under High Pressure',
    topic: 'psychology essay on staying calm composed and logical under social pressure',
    format: 'long',
    duration: 240,
    visualQueries: ['stormy ocean waves dark', 'calm rooftop sunrise', 'chess thinking closeup', 'night highway blur', 'walking misty mountain', 'quiet study lamp', 'hourglass sand closeup', 'steady breathing window'],
  },
  {
    id: 'essay-manipulation-patterns',
    cluster: 'dark-psychology-defense',
    title: '7 Subtle Manipulation Tactics and How Calm People Spot Them',
    topic: 'psychology breakdown of subtle emotional manipulation tactics and calm defense',
    format: 'long',
    duration: 240,
    visualQueries: ['shadow hallway building', 'chess pieces dark table', 'rain night window city', 'two silhouettes talking', 'empty theater seats', 'clock ticking macro', 'mirror reflection dark', 'street fog night'],
  },
  {
    id: 'essay-power-of-boundaries',
    cluster: 'high-value-boundaries',
    title: 'Why Clear Boundaries Make People Respect You Faster',
    topic: 'behavioral psychology why clear calm boundaries improve relationships and respect',
    format: 'long',
    duration: 240,
    visualQueries: ['minimalist modern home', 'walking alone boulevard', 'closing notebook desk', 'sunrise highway empty', 'office desk morning', 'calm river mist', 'coffee terrace quiet', 'confident coat walk'],
  },
  {
    id: 'essay-overthinking-loop',
    cluster: 'focus-emotional-control',
    title: 'Why Your Brain Replays Conversations at Night (And How to Stop)',
    topic: 'psychology of replaying awkward conversations overthinking and mental reset',
    format: 'long',
    duration: 240,
    visualQueries: ['bedroom window night city', 'clock bedside night', 'rain street lamps', 'walking morning park', 'writing journal lamp', 'cold water sink', 'quiet cafe sunrise', 'sky clearing clouds'],
  },
  {
    id: 'essay-first-impressions',
    cluster: 'body-language',
    title: 'The Hidden Psychology of the First 7 Seconds You Meet Someone',
    topic: 'social psychology how first impressions are formed in seven seconds',
    format: 'long',
    duration: 240,
    visualQueries: ['handshake lobby sunlight', 'entering modern cafe', 'confident walk city', 'smiling eyes portrait', 'conversation table coffee', 'elevator doors glass', 'street reflection rain', 'golden hour portrait'],
  },
  {
    id: 'essay-art-of-solitude',
    cluster: 'quiet-power',
    title: 'How Quiet Solitude Sharpens Your Judgment and Focus',
    topic: 'psychology essay on why solitude improves decision making and self awareness',
    format: 'long',
    duration: 240,
    visualQueries: ['train window mountain', 'early dawn lake fog', 'desk lamp writing book', 'solo walk pine forest', 'coffee steam morning', 'empty art museum hall', 'coastal cliff dusk', 'night stars quiet'],
  },
  {
    id: 'essay-social-value-paradox',
    cluster: 'high-value-boundaries',
    title: 'The Availability Paradox: Why Constant Access Lowers Value',
    topic: 'human psychology why scarcity consistency and self respect shape how people value you',
    format: 'long',
    duration: 240,
    visualQueries: ['vintage watch macro', 'phone face down desk', 'city subway rush blur', 'quiet rooftop evening', 'empty cafe table morning', 'bridge fog walking', 'chess board endgame', 'sunset ocean calm'],
  },
];

const CH2_STATE_REL = 'assets/ch2-state.json';

function defaultCh2State() {
  return {
    updatedAtUtc: null,
    lastClusterShort: null,
    lastClusterLong: null,
    lastVoiceIndex: -1,
    usedTopicIds: [],
    usedLongTopicIds: [],
    publishedHistory: [],
  };
}

export async function loadCh2State(rootDir) {
  const dataRoot = getDataRoot(rootDir);
  const loaded = await readCloudJson(dataRoot, CH2_STATE_REL, null, { fallbackReadRoot: rootDir });
  return {
    ...defaultCh2State(),
    ...(loaded && typeof loaded === 'object' ? loaded : {}),
    usedTopicIds: Array.isArray(loaded?.usedTopicIds) ? loaded.usedTopicIds : [],
    usedLongTopicIds: Array.isArray(loaded?.usedLongTopicIds) ? loaded.usedLongTopicIds : [],
    publishedHistory: Array.isArray(loaded?.publishedHistory) ? loaded.publishedHistory : [],
  };
}

export async function saveCh2State(rootDir, state) {
  const dataRoot = getDataRoot(rootDir);
  const next = {
    ...defaultCh2State(),
    ...state,
    updatedAtUtc: new Date().toISOString(),
  };
  await writeCloudJson(dataRoot, CH2_STATE_REL, next, { syncToGist: true });
  return next;
}

async function synthesizeFreshCh2Topic(format = 'short', usedTopics = []) {
  try {
    const seed = format === 'long' ? 'human psychology explained' : 'dark psychology facts';
    const sugRes = await fetch(
      `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=en&gl=US&q=${encodeURIComponent(seed)}`,
      { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(8000) }
    );
    const sugJson = sugRes.ok ? await sugRes.json().catch(() => null) : null;
    const suggestions = Array.isArray(sugJson?.[1]) ? sugJson[1].slice(0, 10) : [];

    if (process.env.GEMINI_API_KEY) {
      const prompt = [
        `Suggest ONE fresh, viral, real-human YouTube ${format === 'long' ? '4-minute psychology video essay' : '38-second psychology Short'} topic for the channel "Quiet Signal".`,
        `Trending US YouTube searches: ${suggestions.join(', ') || 'human psychology, body language, social intelligence'}`,
        `Do NOT repeat any of these recent topics: ${usedTopics.slice(0, 20).join(' | ')}`,
        'NO em-dashes, NO en-dashes, NO AI buzzwords.',
        'Return STRICT JSON only: {"title": "short catchy title", "topic": "search friendly 8-12 word topic", "cluster": "quiet-power"}',
      ].join('\n');

      const res = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': process.env.GEMINI_API_KEY,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.9 },
          }),
          signal: AbortSignal.timeout(15000),
        }
      );
      if (res.ok) {
        const data = await res.json().catch(() => null);
        const text = (data?.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought && p.text).map((p) => p.text).join('');
        const parsed = JSON.parse(text);
        if (parsed?.title && parsed?.topic) {
          return {
            id: `gen-${Date.now()}`,
            cluster: sanitizeText(parsed.cluster || 'quiet-power'),
            title: sanitizeText(parsed.title),
            topic: sanitizeText(parsed.topic),
            format,
            duration: format === 'long' ? 240 : 38,
            visualQueries: ['person thinking window night', 'city night walking alone', 'coffee shop notebook thinking', 'eye contact portrait moody', 'chess strategy closeup', 'rainy city street lights', 'confident portrait sunlight', 'sunset ocean horizon'],
          };
        }
      }
    }
  } catch {
    // non-fatal fallback below
  }
  return null;
}

async function fetchLiveCh2Titles() {
  try {
    const chs = await getMyChannel('ch2');
    const uploadsId = chs?.[0]?.contentDetails?.relatedPlaylists?.uploads;
    if (!uploadsId) return [];
    const pl = await youtubeApi(
      `playlistItems?part=snippet&playlistId=${encodeURIComponent(uploadsId)}&maxResults=50`,
      {},
      'ch2'
    );
    return (pl?.items || []).map((i) => String(i.snippet?.title || '').trim()).filter(Boolean);
  } catch {
    return [];
  }
}

function titleMatchesTopic(liveTitle, topicItem) {
  const lt = String(liveTitle || '').toLowerCase();
  const stop = new Set(['that', 'with', 'from', 'your', 'this', 'what', 'when', 'make', 'more', 'into', 'they', 'their', 'about', 'people', 'quiet', 'real', 'signs', 'sign', 'body', 'language', 'psychology', 'human', 'behavior', 'truth', 'power', 'never', 'will', 'how', 'why', 'the']);
  const words = `${topicItem.title || ''}`
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stop.has(w));
  if (words.length < 2) return lt.includes(topicItem.title.toLowerCase().slice(0, 22));
  const hits = words.filter((w) => lt.includes(w));
  return hits.length >= Math.min(2, words.length);
}

export async function pickNextCh2DailyPlan(
  rootDir,
  { shortDurationOverride = null, longDurationOverride = null } = {}
) {
  const state = await loadCh2State(rootDir);
  const shortCatalog = CH2_PSYCHOLOGY_TOPICS.filter((t) => t.format === 'short');
  const longCatalog = CH2_PSYCHOLOGY_TOPICS.filter((t) => t.format === 'long');

  const usedShortIds = new Set(state.usedTopicIds || []);
  const usedLongIds = new Set(state.usedLongTopicIds || []);

  // Zero-duplicate guard against live YouTube titles on Quiet Signal
  const liveTitles = await fetchLiveCh2Titles();
  let stateSynced = false;
  if (liveTitles.length) {
    for (const t of CH2_PSYCHOLOGY_TOPICS) {
      if (liveTitles.some((lt) => titleMatchesTopic(lt, t))) {
        if (t.format === 'short' && !usedShortIds.has(t.id)) {
          usedShortIds.add(t.id);
          stateSynced = true;
        } else if (t.format === 'long' && !usedLongIds.has(t.id)) {
          usedLongIds.add(t.id);
          stateSynced = true;
        }
      }
    }
    if (stateSynced) {
      state.usedTopicIds = [...usedShortIds];
      state.usedLongTopicIds = [...usedLongIds];
    }
  }

  let shortPick = null;
  const preferTrend = state.lastSourceShort !== 'trend-hunter';
  if (preferTrend) {
    const trendIdea = await popNextTrendIdea(rootDir, 'ch2', liveTitles, { markUsed: false }).catch(() => null);
    if (trendIdea) {
      shortPick = {
        ...trendIdea,
        format: 'short',
        duration: Math.min(22, Number(trendIdea.duration || 20)),
        source: 'trend-hunter',
      };
    }
  }

  let availShort = shortCatalog.filter((t) => !usedShortIds.has(t.id));
  if (state.lastClusterShort) {
    const diffCluster = availShort.filter((t) => t.cluster !== state.lastClusterShort);
    if (diffCluster.length) availShort = diffCluster;
  }

  if (!shortPick) shortPick = availShort[0] || null;
  if (!shortPick) {
    shortPick = await synthesizeFreshCh2Topic(
      'short',
      [...liveTitles, ...(state.publishedHistory || []).map((h) => h.topic).filter(Boolean)]
    );
    if (!shortPick) shortPick = shortCatalog[Math.floor(Math.random() * shortCatalog.length)];
  }

  let availLong = longCatalog.filter((t) => !usedLongIds.has(t.id));
  if (state.lastClusterLong) {
    const diffCluster = availLong.filter((t) => t.cluster !== state.lastClusterLong);
    if (diffCluster.length) availLong = diffCluster;
  }

  let longPick = availLong[0] || null;
  if (!longPick) {
    longPick = await synthesizeFreshCh2Topic(
      'long',
      [...liveTitles, ...(state.publishedHistory || []).map((h) => h.topic).filter(Boolean)]
    );
    if (!longPick) longPick = longCatalog[Math.floor(Math.random() * longCatalog.length)];
  }

  const nextVoiceIdx = (Number(state.lastVoiceIndex ?? -1) + 1) % CH2_VOICES.length;
  const shortVoice = CH2_VOICES[nextVoiceIdx]?.id || 'Enceladus';
  const longVoice = CH2_VOICES[(nextVoiceIdx + 1) % CH2_VOICES.length]?.id || 'Charon';

  return {
    state,
    short: {
      ...shortPick,
      duration: shortDurationOverride ? Number(shortDurationOverride) : Math.min(22, shortPick.duration || 20),
      clips: 6,
      voiceMode: 'guided',
      voiceName: shortVoice,
    },
    long: {
      ...longPick,
      duration: longDurationOverride ? Number(longDurationOverride) : longPick.duration || 240,
      clips: 8,
      voiceMode: 'episode',
      voiceName: longVoice,
    },
  };
}
