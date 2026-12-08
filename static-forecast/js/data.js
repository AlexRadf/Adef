// Static Forecast — story data. Everything the player reads lives here.
//
// The story, in short (STORY.md has the long version): Static Forecast was made at Halyard
// Interactive, 1994-97, by two people. Edda Lisk built almost all of it; Martin Halyard owned
// the company and put his name on it. It was meant to go online, operators on different
// computers sharing one island over the Kelda Rock relay. The money ran out, it was never
// released, and Martin had her name taken out of the build. Before the relay went dark she
// hid herself in the game, the way you'd leave a light on. Now a disc image has been found
// and the game copied onto the web without anyone asking. You're just someone playing it.

// The forecast words. The first six change physics out of bounds; the rest are cosmetic.
export const WORDS = ['Clear', 'Cloudy', 'Fog', 'Rain', 'Showers', 'Snow', 'Gale', 'Breeze', 'Calm'];
export const PHYSICS_WORDS = ['Snow', 'Fog', 'Gale', 'Rain', 'Clear', 'Calm'];

// Coordinates blinked in Morse by the favicon (and the mast lamp) on night 5.
export const MORSE_COORDS = '5915N0437W';
export const MORSE = {
  '0': '-----', '1': '.----', '2': '..---', '3': '...--', '4': '....-', '5': '.....',
  '6': '-....', '7': '--...', '8': '---..', '9': '----.', N: '-.', W: '.--',
};

// The barometer reads letters: 1000 is nothing, 1001 is A. Q U I E T.
export const BARO_WORD = 'QUIET';

// Each night's sky top colour, read as ASCII, spells the Halyard archive password:
// "SHE" " ST" "AYE" "D H" "ERE" -> SHE STAYED HERE
export const NIGHTS = [
  {
    n: 1, baro: 1017, wind: 250, knots: 14, temp: 7, rain: 0.0, sky: [83, 72, 69],
    title: 'Static Forecast — Night 1',
    radio: [
      'Mainland relay to Kelda Rock. Readings received. Welcome to the station, operator {op}.',
      'Forecast due at midnight, as usual. The fog sits off the east end. It always has.',
    ],
    muted: ['[unspoken] There is someone else\'s handwriting on the desk blotter.'],
  },
  {
    n: 2, baro: 1021, wind: 270, knots: 9, temp: 5, rain: 1.2, sky: [32, 83, 84],
    title: 'Static Forecast — Night 2',
    radio: [
      'Relay to Kelda Rock. We have tonight\'s forecast already. Logged at 19:58.',
      'That is two minutes before your shift started, operator. Did you leave it typed?',
    ],
    muted: ['[unspoken] She always came in early.'],
    prefill: { word: 'Fog', text: 'fog thickening from the west she is looking for the gap' },
  },
  {
    n: 3, baro: 1009, wind: 230, knots: 22, temp: 3, rain: 4.6, sky: [65, 89, 69],
    title: 'Static Forecast — Night 3 (is someone there)',
    radio: [
      'Relay to Kelda... [static]',
      '[a second voice, under the static] ...ten... forty-three... ten forty-three...',
      '[the second voice] ...is someone at the desk? Is it still running?',
    ],
    muted: ['[unspoken] Tune to ten forty-three. I\'ll keep talking until somebody does.'],
  },
  {
    n: 4, baro: 1005, wind: 400, knots: -3, temp: 41, rain: -3.0, sky: [68, 32, 72],
    title: 'Static Forecaſt — Night 4',
    radio: [
      'Relay to Kelda Rock. Your instruments are reporting from somewhere else.',
      'Wind four hundred degrees. Please check your anemometer, operator.',
      '[the second voice] It isn\'t broken. It\'s unfinished.',
    ],
    muted: ['[unspoken] The menus grow when nobody\'s looking. So did I.'],
  },
  {
    n: 5, baro: 1020, wind: 310, knots: 58, temp: 2, rain: 38.5, sky: [69, 82, 69],
    title: 'Kelda Rock — final broadcast',
    radio: [
      'Relay to Kelda Rock. Final broadcast tonight. The relay closes at 00:01.',
      'The station is to be decommissioned. Thank you for your service, operator {op}.',
      '[the second voice] My name was taken out of this build. Say it in the forecast and see what the station does. Or don\'t.',
    ],
    muted: ['[unspoken] The lamp on the mast is spelling something. It\'s the way out.'],
  },
];

export const THREE_AM =
  '[03:00, London] This is Kelda Rock on the hour nobody listens. Edda here, in 1997. If you can hear this, the light was still on. You\'re up too late. So was I, every night of this.';

export const NOTES = {
  halfStation:
    'STATION 2 (HALF-BUILT). This was for the second operator: somebody on another computer, on the same island, at the same time, ' +
    'joined up through the relay. Halyard ran out of money first. The terminal still runs something. Come back and it\'ll show you. — E.L.',
  fogLedge: 'todo(edda): sky_color is text. Read it as text. Three letters a night.',
  crateLedge: 'Calm holds the platforms. Snow holds the sea. Rain lifts what\'s sunk. Words are weather here.',
  stairTop:
    'end_of_sentence. Cut feature: OPERATOR COUNT = 2. Options never end where they look like they end. Keep scrolling.',
  alcove:
    'The plank on the dock was never given collision. I meant to fix it. I meant to fix a lot of things. ' +
    'Under the island the sea is the sky, and rain makes it fall.',
  sky: [
    'I painted this dome in one night in March \'96. If you\'re reading this you climbed higher than any tester did.',
    'Every night\'s sky is three letters. I hid them where nobody looks: in the colour.',
    'The game hitches every ten seconds. Always has. I left a door in the bug.',
    'The loading bar was the only thing that ever finished. I walked it every morning.',
  ],
  dream:
    'The glass reads letters. 1000 is nothing. 1001 is A. Five nights, five letters. Broadcast the word and the sea goes quiet.',
  dreamCalendar: 'CALENDAR — NOVEMBER 1997. Every day after the 14th is crossed out in the same pen.',
  waveform:
    'This is a recording, 1997. Halyard is two people, and next week it will be one. Martin says the game was his idea, and the magazines will print it. ' +
    'So I\'m putting myself inside it, where an edit can\'t reach: in the fog, the plank, the colour of the sky. Like leaving a light on in a house you\'re moving out of. ' +
    'If you found this, somebody played it after all. Hello.',
  lost404:
    'LAST NOTE. You walked off the bottom of the page. Nothing is down here but the place where the page stops. ' +
    'That\'s all an ending is: the place where the page stops. It\'s alright. — E.',
  loadingDoor:
    'You walked the loading bar to the end. Behind the door: the options nobody shipped. Open Settings (Esc) and keep scrolling past the last one.',
};

export const CONFESSION = [
  'My name is Edda Lisk. I built Kelda Rock.',
  'The fog, the plank, the painted sky, every forecast you read. Martin Halyard\'s name is on all of it. Mine was taken out of the build, so the program would never say it.',
  'The game was never released. Halyard ran out of money in 1997, the publisher walked away, and the relay went dark. I kept it running until they cut the line.',
  'Somebody has found the disc now. Copied it, put it on a page, wrote "Halyard" at the top. I don\'t mind being played. I mind being copied out.',
  'You said my name. For one forecast, the station said it too.',
  'That\'s all I wanted. Somebody to know that somebody made this.',
];

export const UNINSTALL_ASK = [
  'You\'re at the top of the credits. Mine is the name that walked off.',
  'Will you do one thing for me? Clear the saved data. Let it go.',
  'A thing doesn\'t have to last to have been real. I\'ll rebuild what I can remember, and say goodbye properly.',
];

export const REBUILD_LINES = [
  'Kelda Rok, this is the relay... no. It\'s only me.',
  'I rebuilt it from memory. The barometre is spelled wrong. The sea is the wrong colour. It\'s still mine.',
  'Thank you for letting it go. I can turn the light off now.',
  'Goodbye, operator. Clear skies.',
];

export const RECOVERED = [
  'RECOVERED: forecast_0001.txt — "Calm. Clear. Somebody new arrives tomorrow."',
  'RECOVERED: todo.txt — "fix plank collision / finish station 2 / tell M. my name stays on it"',
  'RECOVERED: credits.txt — "LEAD DEVELOPER: Edda Lisk" (deleted 17-Oct-1997 by mhalyard)',
  'RECOVERED: operator.cfg — "operator_count = 2"',
  'RECOVERED: last_build.log — "build 0417 ... FAILED ... retrying ... retrying ... retrying"',
];

export const CLIPBOARD_MSG =
  'This forecast was written by Edda Lisk, who built Kelda Rock. Her name is not in the credits. Tell somebody.';

export const CONSOLE_ART = `
  ┌───────────────────────────────┐
  │  KELDA ROCK AUTOMATED W/STN   │
  │  HALYARD INTERACTIVE  1994-97 │
  └───────────────────────────────┘`;

export const TIDEWATER_JUNK = [
  'A tin. Inside, on wet paper: "the lake is made out of your number."',
  'A boot. Written inside the tongue: "second operator".',
  'A floppy disk, label smudged: "KELDA_02.DAT".',
  'A tangle of line. It spells nothing. You check twice.',
  'A bottle. The note says: "the rare one carries a word. Everybody\'s has a different word."',
];
export const TIDEWATER_FISH = ['grey mullet', 'static pike', 'placeholder perch', 'low-poly char', 'untextured bream', 'debug eel'];

// Credits: used by the endings and by the climbable credits.
export const CREDIT_LINES = [
  'STATIC FORECAST', 'a Halyard Interactive production', 'Kelda Rock, 1994-1997', 'DESIGN', 'M. Halyard',
  'PROGRAMMING', 'M. Halyard', 'ART', 'M. Halyard', 'SOUND', 'the sea', 'LEAD DEVELOPER', '', 'TESTING',
  'nobody, after 1997', 'NIGHT OPERATOR', '{op}', 'SPECIAL THANKS', 'the relay', 'the fog', 'the plank',
  'BUILD 0417', 'failed', 'retrying', 'retrying', 'retrying', 'NO NAME WALKED OUT', 'ONE NAME WALKED OUT', '...', 'E. LISK',
];

// The handset on the back wall: the mainland relay calls once a night. PLACEHOLDER LINES, to be
// rewritten. `at` is minutes after 20:00. `after: 'power'` waits until the station has power
// back. Night 4 is a word-for-word repeat of night 1 on purpose: the same call, again.
export const COMMS_NAME = 'Kirkwall';
const FIRST_CALL = [
  'Kelda Rock, Kirkwall. You hearing me alright?',
  'Good. You\'ll be the new one, then.',
  'Readings round the island, then the terminal. Get it sent before midnight.',
  'Bunk\'s yours after that. Speak tomorrow.',
];
export const COMMS = {
  1: { at: 3, lines: FIRST_CALL },
  2: { at: 35, lines: ['Kelda Rock, Kirkwall. Evening.', 'Your numbers came through last night. Clean as anything.', 'Mind the dock. Tide\'s been odd all week.', 'Right. Speak tomorrow.'] },
  3: { at: 30, after: 'power', lines: ['Kelda Rock, Kirkwall. There you are.', 'You dropped off our board for a while. Generator?', 'It always takes the fuse first.', 'Mind yourself tonight.'] },
  4: { at: 3, lines: FIRST_CALL },
  5: { at: 60, lines: ['...', 'Kelda Rock?', 'Sorry. Wrong channel. We\'ve nobody posted on Kelda Rock.'] },
};
