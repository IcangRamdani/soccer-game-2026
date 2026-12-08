// Pitch geometry, markings, goal frames, and spatial queries for Pitch Fever.

export const CANVAS_W = 1280, CANVAS_H = 800;

export const PITCH = Object.freeze({
  apronLeft: 122, apronRight: 1158, apronTop: 108, apronBottom: 712,
  left: 174, right: 1106, top: 146, bottom: 674, width: 932, height: 528, cx: 640, cy: 410,
  centerRadius: 74, penaltyWidth: 150, penaltyHeight: 304, goalAreaWidth: 54, goalAreaHeight: 186,
  penaltySpotOffset: 106, penaltyArcRadius: 72, cornerRadius: 18,
  goalHeight: 152, goalDepth: 42, goalTop: 334, goalBottom: 486, postRadius: 6, crossbarHeight: 44, stripes: 12,
});

export function getGoalPosts() {
  return [
    { x: PITCH.left, y: PITCH.goalTop, side: 'left' }, { x: PITCH.left, y: PITCH.goalBottom, side: 'left' },
    { x: PITCH.right, y: PITCH.goalTop, side: 'right' }, { x: PITCH.right, y: PITCH.goalBottom, side: 'right' },
  ];
}

export const getGoalCenter = (team) => ({ x: team === 'red' ? PITCH.left : PITCH.right, y: PITCH.cy });

export function isInsidePenaltyBox(x, y, team) {
  if (Math.abs(y - PITCH.cy) > PITCH.penaltyHeight / 2) return false;
  return team === 'red' ? (x >= PITCH.left && x <= PITCH.left + PITCH.penaltyWidth) : (x <= PITCH.right && x >= PITCH.right - PITCH.penaltyWidth);
}

export function clampPlayerToField(p, r) {
  p.x = Math.max(PITCH.left - 12 + r, Math.min(PITCH.right + 12 - r, p.x));
  p.y = Math.max(PITCH.top - 12 + r, Math.min(PITCH.bottom + 12 - r, p.y));
}
