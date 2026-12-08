// Saved data: localStorage only, every key starts with "kelda." so the Uninstall ending
// can clear exactly this game's data and nothing else.
const KEY = 'kelda.save';

export function newOpId() {
  return 'OP-' + String(1000 + Math.floor(Math.random() * 9000));
}

export function defaultSettings() {
  return {
    steady: false, muted: false, subtitles: true,
    gravity: 1, memory: true, operators: 1, letHerFinish: false, fogDistance: 'normal', graphics: 'full', music: true, labels: false,
  };
}

export function defaultSave() {
  return {
    v: 1,
    opId: newOpId(),
    firstNight: null,
    night: 1,
    weather: 'Calm',
    forecasts: [],
    flags: {},
    footprints: {},
    endings: [],
    corrupted: false,
    halfStationVisits: 0,
    settings: defaultSettings(),
  };
}

export function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.v === 1) {
      return Object.assign(defaultSave(), s, { settings: Object.assign(defaultSettings(), s.settings || {}) });
    }
  } catch { /* corrupt or missing: start fresh */ }
  return null;
}

export function store(save) {
  try {
    // With the cut "Memory" option off, the station keeps your settings and forgets you.
    const out = save.settings.memory === false
      ? Object.assign({}, save, { footprints: {}, forecasts: [] })
      : save;
    localStorage.setItem(KEY, JSON.stringify(out));
  } catch { /* storage full or blocked: the game still runs, it just forgets */ }
}

// `keep` lists keys to leave alone: starting over with a new operator keeps kelda.visits.
export function wipe(keep = []) {
  for (const k of Object.keys(localStorage)) if (k.startsWith('kelda.') && !keep.includes(k)) localStorage.removeItem(k);
}
