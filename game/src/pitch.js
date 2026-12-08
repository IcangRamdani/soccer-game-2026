// Pitch geometry, markings, goal frames, and spatial queries for Pitch Fever.

export const CANVAS_W = 1280;
export const CANVAS_H = 800;

export const PITCH = Object.freeze({
  // Outer stadium turf apron inside perimeter boards
  apronLeft: 122,
  apronRight: 1158,
  apronTop: 108,
  apronBottom: 712,

  // Marked playing pitch touchlines & goal lines
  left: 174,
  right: 1106,
  top: 146,
  bottom: 674,
  width: 932,
  height: 528,
  cx: 640,
  cy: 410,

  // Markings
  centerRadius: 74,
  penaltyWidth: 150,
  penaltyHeight: 304,
  goalAreaWidth: 54,
  goalAreaHeight: 186,
  penaltySpotOffset: 106,
  penaltyArcRadius: 72,
  cornerRadius: 18,

  // Goals
  goalHeight: 152,
  goalDepth: 42,
  goalTop: 410 - 76,
  goalBottom: 410 + 76,
  postRadius: 6,
  crossbarHeight: 44, // virtual Z height of the crossbar

  // Mowing stripes
  stripes: 12,
});

export function getGoalPosts() {
  return [
    { x: PITCH.left, y: PITCH.goalTop, side: 'left' },
    { x: PITCH.left, y: PITCH.goalBottom, side: 'left' },
    { x: PITCH.right, y: PITCH.goalTop, side: 'right' },
    { x: PITCH.right, y: PITCH.goalBottom, side: 'right' },
  ];
}

export function getGoalCenter(defendingTeam) {
  // Red defends left goal, Blue defends right goal
  return defendingTeam === 'red'
    ? { x: PITCH.left, y: PITCH.cy }
    : { x: PITCH.right, y: PITCH.cy };
}

export function isInsidePenaltyBox(x, y, defendingTeam) {
  const halfH = PITCH.penaltyHeight / 2;
  if (y < PITCH.cy - halfH || y > PITCH.cy + halfH) return false;
  if (defendingTeam === 'red') {
    return x >= PITCH.left && x <= PITCH.left + PITCH.penaltyWidth;
  }
  return x <= PITCH.right && x >= PITCH.right - PITCH.penaltyWidth;
}

export function clampPlayerToField(p, radius) {
  const minX = PITCH.left - 12 + radius;
  const maxX = PITCH.right + 12 - radius;
  const minY = PITCH.top - 12 + radius;
  const maxY = PITCH.bottom + 12 - radius;
  if (p.x < minX) p.x = minX;
  if (p.x > maxX) p.x = maxX;
  if (p.y < minY) p.y = minY;
  if (p.y > maxY) p.y = maxY;
}
