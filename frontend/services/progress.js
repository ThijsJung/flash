// Review progress, kept in this browser's localStorage: one item per sheet,
// holding { [cardKey]: entry }. See models/schedule.js for what an entry is.

const storageKey = sheetId => `flash_progress:${sheetId}`;

// Cards have no ID in the sheet, so editing a card's front text resets its progress.
const cardKey = card => JSON.stringify([card.deck_id, card.front.trim()]);

function read(sheetId) {
  try {
    return JSON.parse(localStorage.getItem(storageKey(sheetId))) ?? {};
  } catch {
    return {};
  }
}

// Returns a lookup: card → entry, or undefined for a new card.
export function load(sheetId) {
  const entries = read(sheetId);
  return card => entries[cardKey(card)];
}

export function save(sheetId, card, entry) {
  // Read again before writing, so answers from another open tab are kept
  const entries = read(sheetId);
  entries[cardKey(card)] = entry;
  try {
    localStorage.setItem(storageKey(sheetId), JSON.stringify(entries));
  } catch (e) {
    console.warn('Could not save review progress.', e);
  }
}
