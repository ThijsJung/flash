// Leitner schedule. Pure functions: no DOM, no storage.
//
// An entry is { box, due }: box is 1-5, due is a local calendar day (YYYY-MM-DD).
// A card without an entry is new.

const INTERVALS = [1, 3, 7, 14, 30]; // days to wait in box 1, 2, ...

// Whole days, so a card studied late in the evening is due the next morning.
// The format sorts chronologically, so days compare as plain strings.
export function dayString(date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day   = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function entryInBox(box, now) {
  const due = new Date(now.getFullYear(), now.getMonth(), now.getDate() + INTERVALS[box - 1]);
  return { box, due: dayString(due) };
}

export function nextReview(entry, known, now) {
  if (!known) return entryInBox(1, now);
  if (!entry) return entryInBox(2, now);
  // Knowing a card before it is due proves little, so extra practice doesn't promote it
  if (entry.due > dayString(now)) return entry;
  return entryInBox(Math.min(entry.box + 1, INTERVALS.length), now);
}

// Picks `size` cards: due first, then new, then not yet due (soonest first).
// Ties, and the returned cards, keep the order of `cards`.
export function pickCards(cards, entryFor, size, now) {
  const today = dayString(now);
  const sortKey = card => {
    const entry = entryFor(card);
    if (!entry) return '1';
    return entry.due <= today ? '0' : `2 ${entry.due}`;
  };
  const byPriority = cards
    .map(card => ({ card, key: sortKey(card) }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const picked = new Set(byPriority.slice(0, size).map(({ card }) => card));
  return cards.filter(card => picked.has(card));
}

// nextDue is the first day a not-yet-due card comes back, or null if there is none.
export function summarise(cards, entryFor, now) {
  const today = dayString(now);
  const summary = { due: 0, fresh: 0, nextDue: null };
  cards.forEach(card => {
    const entry = entryFor(card);
    if (!entry) summary.fresh++;
    else if (entry.due <= today) summary.due++;
    else if (!summary.nextDue || entry.due < summary.nextDue) summary.nextDue = entry.due;
  });
  return summary;
}
