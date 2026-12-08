// 11-player squads for all 8 Winter Cup clubs and 5v5 formation mappings (4-4-2, 4-3-3, 3-5-2).

const HAIRS = ['#1e1b18', '#2c1e16', '#5a3825', '#7c2d12', '#27272a', '#78350f', '#1f2937', '#3b2416'];
const SKINS = ['#f1c29b', '#c68642', '#f3cfb3', '#e0ac69', '#f5d0b5', '#e6b895', '#8d5524', '#d49a6a'];
const RAW = {
  redcrest: '1:GK:V. Frost|4:DEF:M. Reid|2:DEF:C. Halstead|3:DEF:N. Mercer|7:MID:K. Solis|10:MID:L. Vance|6:MID:T. Ashford|5:MID:E. Rowan|9:FWD:R. Calder|11:FWD:D. Harlan|8:FWD:O. Bramwell',
  glacier: '1:GK:T. Lind|3:DEF:D. Novak|2:DEF:P. Vester|4:DEF:K. Holm|6:MID:S. Kova|8:MID:J. Hale|5:MID:M. Ekstrom|10:MID:R. Nystrom|11:FWD:A. Berg|9:FWD:F. Lindholm|7:FWD:B. Halvor',
  northwind: '1:GK:H. Kestrel|4:DEF:G. Fenwick|2:DEF:A. Torvald|3:DEF:S. Brekke|7:MID:M. Alver|10:MID:C. Redfern|6:MID:I. Solberg|5:MID:J. Marlow|9:FWD:E. Falken|11:FWD:L. Garven|8:FWD:T. Corvus',
  silverpeak: '1:GK:R. Craggs|4:DEF:D. Kellen|2:DEF:V. Orlov|3:DEF:F. Aldridge|7:MID:N. Valen|10:MID:S. Tarrant|6:MID:A. Mirek|5:MID:K. Renwick|9:FWD:M. Thorne|11:FWD:J. Calver|8:FWD:P. Draven',
  fjordline: '1:GK:O. Skagen|4:DEF:B. Norder|2:DEF:H. Viklund|3:DEF:T. Dalen|7:MID:L. Riven|10:MID:E. Kjell|6:MID:M. Sunde|5:MID:C. Ostvik|9:FWD:K. Havik|11:FWD:S. Brann|8:FWD:A. Lunden',
  coppermill: '1:GK:G. Foundry|4:DEF:W. Barret|2:DEF:R. Cinder|3:DEF:J. Hollis|7:MID:D. Beckett|10:MID:A. Keeton|6:MID:F. Langdon|5:MID:T. Morland|9:FWD:H. Vane|11:FWD:C. Aldwin|8:FWD:M. Pembrook',
  timberfall: '1:GK:S. Oakridge|4:DEF:L. Bramble|2:DEF:K. Hawthorn|3:DEF:E. Cedric|7:MID:R. Sylvan|10:MID:J. Piner|6:MID:D. Linden|5:MID:N. Wessex|9:FWD:B. Ashwood|11:FWD:T. Verdan|8:FWD:G. Briar',
  highland: '1:GK:C. Dunmore|4:DEF:I. Caldon|2:DEF:M. Lochlan|3:DEF:D. Baird|7:MID:A. Cairn|10:MID:R. Taggart|6:MID:S. Kilgore|5:MID:E. Munro|9:FWD:K. Strathmore|11:FWD:F. Glennon|8:FWD:J. Torran',
};
const sl = (role, hx, hy) => ({ role, hx, hy });
export const FORMATIONS = Object.freeze({
  '4-4-2': { id: '4-4-2', label: '4-4-2', shape: 'Balanced 1-2-1', slots: [sl('GK', -0.92, 0), sl('DEF', -0.58, 0), sl('MID', -0.24, -0.46), sl('MID', -0.24, 0.46), sl('FWD', -0.05, 0)] },
  '4-3-3': { id: '4-3-3', label: '4-3-3', shape: 'Attacking 1-1-2', slots: [sl('GK', -0.92, 0), sl('DEF', -0.62, 0), sl('MID', -0.28, 0), sl('FWD', -0.08, -0.42), sl('FWD', -0.08, 0.42)] },
  '3-5-2': { id: '3-5-2', label: '3-5-2', shape: 'Midfield 0-3-1', slots: [sl('GK', -0.92, 0), sl('MID', -0.46, 0), sl('MID', -0.20, -0.52), sl('MID', -0.20, 0.52), sl('FWD', -0.05, 0)] },
});
const cache = new Map();
function parseClub(id) {
  const k = RAW[id] ? id : 'redcrest';
  if (!cache.has(k)) {
    const h = [...k].reduce((a, c) => a + c.charCodeAt(0), 0);
    cache.set(k, RAW[k].split('|').map((e, i) => {
      const [n, role, name] = e.split(':');
      return { num: +n, role, name, hair: HAIRS[(h + i * 3) % 8], skin: SKINS[(h + i * 5) % 8] };
    }));
  }
  return cache.get(k);
}
export const getSquad = (id) => [...parseClub(id)].sort((a, b) => a.num - b.num);
export const getFormation = (k) => FORMATIONS[k] || FORMATIONS['4-4-2'];
export function pickStarters(id, fKey = '4-4-2', side = 'red') {
  const raw = parseClub(id), used = new Set(), s = side === 'blue' ? -1 : 1;
  return getFormation(fKey).slots.map((slot) => {
    const p = raw.find((x) => x.role === slot.role && !used.has(x.num)) || raw.find((x) => !used.has(x.num));
    used.add(p.num);
    return { ...p, role: slot.role, hx: slot.hx * s, hy: slot.hy };
  });
}
