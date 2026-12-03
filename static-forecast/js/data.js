// Static Forecast — story data. Everything the player reads lives here.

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
    morning: 'Nothing has changed. That is the last time you will be able to say so.',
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
    morning: 'Your forecast was typed before you arrived. One of the dock planks has stopped being solid.',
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
    morning: 'There are voices in the static. The fog has come closer in the night.',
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
    morning: 'The instruments read impossible values. The settings menu is longer than it was.',
  },
  {
    n: 5, baro: 1020, wind: 310, knots: 58, temp: 2, rain: 38.5, sky: [69, 82, 69],
    title: 'Kelda Rock — final broadcast',
    radio: [
      'Relay to Kelda Rock. Final broadcast tonight. The relay closes at 00:01.',
      'The station is to be decommissioned. Thank you for your service, operator {op}.',
      '[the second voice] Say my name if you want it to stop. Or don\'t.',
    ],
    muted: ['[unspoken] The lamp on the mast is spelling something. It\'s the way out.'],
    morning: 'A storm. The last night.',
  },
];

export const THREE_AM =
  '[03:00, London] This is Kelda Rock on the hour nobody listens. Edda here. If you can hear this, you\'re up too late. So am I. So am I, for good.';

export const NOTES = {
  halfStation:
    'STATION 2 (HALF-BUILT). I was going to put a second operator here. Then Halyard closed and I stayed. ' +
    'The terminal still runs something. Come back and it\'ll show you. — E.L.',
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
    'This is a recording, 1997. Halyard is two people, and one of them is leaving. I don\'t know how to stop making this, ' +
    'so I\'m putting myself inside it, the way you\'d leave a light on. If you found this, you\'re the second operator. Hello.',
  lost404:
    'LAST NOTE. You walked off the bottom of the page. Nothing is down here but the place where the page stops. ' +
    'That\'s all an ending is: the place where the page stops. It\'s alright. — E.',
  loadingDoor:
    'You walked the loading bar to the end. Behind the door: the options nobody shipped. Open Settings (Esc) and keep scrolling past the last one.',
};

export const CONFESSION = [
  'I am Edda Lisk. I was the lead developer of Static Forecast.',
  'In 1997 the studio closed and the build stopped compiling, but the station kept running.',
  'Someone had to write the forecasts. So I wrote them. Every one.',
  'I made the fog to keep you on the island. I left the plank without collision because I wanted someone to fall through.',
  'I\'m sorry. I didn\'t want it to end with nobody listening.',
  'You said my name. That is the end of the forecast.',
];

export const UNINSTALL_ASK = [
  'You\'re at the top of the credits. Mine is the name that walked off.',
  'Will you do one thing for me? Clear the saved data. Let it end.',
  'I\'ll rebuild what I can remember, and say goodbye properly.',
];

export const REBUILD_LINES = [
  'Kelda Rok, this is the relay... no. It\'s only me.',
  'I rebuilt it from memory. The barometre is spelled wrong. The sea is the wrong colour.',
  'Thank you for clearing it. I can stop now.',
  'Goodbye, operator. Clear skies.',
];

export const RECOVERED = [
  'RECOVERED: forecast_0001.txt — "Calm. Clear. Somebody new arrives tomorrow."',
  'RECOVERED: todo.txt — "fix plank collision / finish station 2 / tell M. I\'m staying"',
  'RECOVERED: operator.cfg — "operator_count = 2"',
  'RECOVERED: last_build.log — "build 0417 ... FAILED ... retrying ... retrying ... retrying"',
];

export const CLIPBOARD_MSG =
  'This forecast was written by Edda Lisk, Kelda Rock AWS. She is still at the desk. Tell somebody.';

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
