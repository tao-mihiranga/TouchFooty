// Team identity: a stock club plus whatever the player has customised.
// Kept free of DOM and three.js so the rules engine and the UI can share it.
import { CLUBS } from './constants.js';

export function initials(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 'TEAM';
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words.slice(0, 3).map((w) => w[0]).join('').toUpperCase();
}

const clean = (v) => (typeof v === 'string' ? v.trim() : '');

// `custom` is what the menu collected: { name, short, primary, secondary, logo }
// Colours are numbers (0xRRGGBB) or null/undefined to keep the club's own.
export function customClub(base, custom) {
  if (!base) base = CLUBS[0];
  if (!custom) return base;
  const name = clean(custom.name).slice(0, 26);
  const short = clean(custom.short).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  const primary = Number.isFinite(custom.primary) ? custom.primary : null;
  const secondary = Number.isFinite(custom.secondary) ? custom.secondary : null;
  const accent = Number.isFinite(custom.accent) ? custom.accent : null;
  const logo = typeof custom.logo === 'string' && custom.logo.startsWith('data:') ? custom.logo : null;
  const touched = !!(name || short || primary !== null || secondary !== null || accent !== null || logo);
  if (!touched) return base;

  const full = name || base.name;
  const words = full.split(/\s+/);
  const city = words.length > 1 ? words[0] : (base.city || '');
  const display = words.length > 1 ? words.slice(1).join(' ') : full;

  return {
    ...base,
    id: (base.id || 'club') + '-custom',
    name: full,
    city,
    display,
    short: short || initials(full),
    primary: primary !== null ? primary : base.primary,
    secondary: secondary !== null ? secondary : base.secondary,
    accent: accent !== null ? accent : (base.accent ?? 0x101820),
    logo,
    custom: true,
  };
}

// Best label for a scorebug / card: "Sydney" over "Sabres".
export function clubParts(club) {
  if (!club) return { city: '', club: '' };
  if (club.display) return { city: club.city || '', club: club.display };
  const words = String(club.name || '').split(/\s+/);
  return {
    city: club.city || (words.length > 1 ? words[0] : ''),
    club: words.length > 1 ? words.slice(1).join(' ') : (club.name || ''),
  };
}

export const hexToInt = (hex) => {
  const h = String(hex || '').replace('#', '');
  const v = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return Number.isFinite(v) ? v : null;
};

export const intToHex = (n) => '#' + (n >>> 0).toString(16).padStart(6, '0').slice(-6);
