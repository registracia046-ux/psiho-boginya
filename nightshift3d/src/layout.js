/* План здания. Все размеры в метрах.
   Схема сверху:

     Заброшенное крыло      Старый блок
     101..106               201..206
          |                       |
     +--------- поперечный коридор ---------+   z 22..25
          |
          |  основной коридор  1..6         z -4..22
          |
       пост дежурного                      z -16..-4
*/

export const H = 3.2;          // высота потолков
export const WALL = 0.22;      // толщина стен

export const CORRIDORS = {
  post: { x0: -6, x1: 6, z0: -16, z1: -4, sector: 'post' },
  main: { x0: -2, x1: 2, z0: -4, z1: 22, sector: 'main' },
  cross: { x0: -14, x1: 14, z0: 22, z1: 25, sector: 'main' },
  wing: { x0: -14, x1: -10, z0: 25, z1: 45, sector: 'wing' },
  block: { x0: 10, x1: 14, z0: 25, z1: 45, sector: 'block' }
};

/* Отделения. side: -1 — дверь в западной стене коридора, 1 — в восточной.
   room: границы палаты. */
export const WARDS = [
  { id: '1', sector: 'main', side: -1, z: 2, corridor: 'main' },
  { id: '2', sector: 'main', side: 1, z: 5, corridor: 'main' },
  { id: '3', sector: 'main', side: -1, z: 8, corridor: 'main' },
  { id: '4', sector: 'main', side: 1, z: 11, corridor: 'main' },
  { id: '5', sector: 'main', side: -1, z: 14, corridor: 'main' },
  { id: '6', sector: 'main', side: 1, z: 17, corridor: 'main' },
  { id: '101', sector: 'wing', side: -1, z: 28, corridor: 'wing' },
  { id: '102', sector: 'wing', side: 1, z: 31, corridor: 'wing' },
  { id: '103', sector: 'wing', side: -1, z: 34, corridor: 'wing' },
  { id: '104', sector: 'wing', side: 1, z: 37, corridor: 'wing' },
  { id: '105', sector: 'wing', side: -1, z: 40, corridor: 'wing' },
  { id: '106', sector: 'wing', side: 1, z: 43, corridor: 'wing' },
  { id: '201', sector: 'block', side: -1, z: 28, corridor: 'block' },
  { id: '202', sector: 'block', side: 1, z: 31, corridor: 'block' },
  { id: '203', sector: 'block', side: -1, z: 34, corridor: 'block' },
  { id: '204', sector: 'block', side: 1, z: 37, corridor: 'block' },
  { id: '205', sector: 'block', side: -1, z: 40, corridor: 'block' },
  { id: '206', sector: 'block', side: 1, z: 43, corridor: 'block' }
];

/* Границы палаты по её отделению: глубина 4 м, ширина 4 м. */
export function wardBounds(ward) {
  const c = CORRIDORS[ward.corridor];
  const wallX = ward.side < 0 ? c.x0 : c.x1;
  const depth = 4;
  return {
    x0: ward.side < 0 ? wallX - depth : wallX,
    x1: ward.side < 0 ? wallX : wallX + depth,
    z0: ward.z - 2,
    z1: ward.z + 2
  };
}

/* Проёмы в стенах коридоров: [коридор, сторона, от, до] */
export const GAPS = [
  // пост дежурного → основной коридор
  ['post', 'north', -1.6, 1.6],
  ['post', 'south', -1.2, 1.2],
  // основной коридор → пост дежурного (обратная сторона проёма)
  ['main', 'south', -1.6, 1.6],
  // основной коридор → поперечный
  ['main', 'north', -1.6, 1.6],
  // поперечный → основной коридор
  ['cross', 'south', -1.6, 1.6],
  // поперечный → крыло и старый блок
  ['cross', 'north', -13, -11],
  ['cross', 'north', 11, 13],
  // крыло и старый блок → поперечный
  ['wing', 'south', -13, -11],
  ['block', 'south', 11, 13]
];

/* Границы дверных проёмов палат: [коридор, сторона, центр по z, ширина] */
export function doorGaps() {
  const out = [];
  for (const w of WARDS) {
    out.push([w.corridor, w.side < 0 ? 'west' : 'east', w.z, 1.35]);
  }
  return out;
}

/* Секторные настройки: палитра, свет, гамма. */
export const SECTORS = {
  post: {
    label: 'Пост дежурного',
    fog: [0.05, 0.07, 0.06],
    fogDensity: 0.018,
    ambient: [0.30, 0.32, 0.28],
    lamp: [1.0, 0.86, 0.62],
    lampIntensity: 1.55,
    dim: 0.62,
    plaster: [1.0, 0.98, 0.92],
    floor: [1.0, 0.99, 0.95],
    door: [0.85, 0.78, 0.62]
  },
  main: {
    label: 'Основной корпус',
    fog: [0.04, 0.06, 0.055],
    fogDensity: 0.022,
    ambient: [0.26, 0.30, 0.28],
    lamp: [0.92, 1.0, 0.94],
    lampIntensity: 1.45,
    dim: 0.5,
    plaster: [0.86, 0.95, 0.88],
    floor: [0.92, 1.0, 0.93],
    door: [0.78, 0.88, 0.80]
  },
  wing: {
    label: 'Заброшенное крыло',
    fog: [0.03, 0.045, 0.05],
    fogDensity: 0.03,
    ambient: [0.18, 0.24, 0.26],
    lamp: [0.80, 0.92, 1.0],
    lampIntensity: 0.7,
    dim: 0.38,
    plaster: [0.72, 0.84, 0.86],
    floor: [0.74, 0.86, 0.88],
    door: [0.62, 0.72, 0.76]
  },
  block: {
    label: 'Старый блок',
    fog: [0.07, 0.065, 0.04],
    fogDensity: 0.026,
    ambient: [0.30, 0.28, 0.20],
    lamp: [1.0, 0.90, 0.62],
    lampIntensity: 0.95,
    dim: 0.46,
    plaster: [1.0, 0.95, 0.78],
    floor: [1.0, 0.96, 0.80],
    door: [0.86, 0.78, 0.58]
  }
};

/* Старт игрока: в посте дежурного, лицом в коридор. */
export const SPAWN = { x: 0, z: -8.5, yaw: 0 };
