import { foundationSchema } from './schema.js';
const aliases: Record<string, string> = {
  activity: 'monitor_heart',
  'arrow-left': 'arrow_back',
  'arrow-right': 'arrow_forward',
  bell: 'notifications',
  calendar: 'calendar_today',
  car: 'directions_car',
  'chevron-down': 'expand_more',
  'chevron-up': 'expand_less',
  clock: 'schedule',
  copy: 'content_copy',
  droplet: 'water_drop',
  'external-link': 'open_in_new',
  eye: 'visibility',
  'eye-off': 'visibility_off',
  file: 'description',
  filter: 'filter_list',
  globe: 'public',
  grid: 'grid_view',
  heart: 'favorite',
  'heart-pulse': 'monitor_heart',
  'map-pin': 'location_on',
  minus: 'remove',
  moon: 'dark_mode',
  more: 'more_horiz',
  music: 'music_note',
  paperclip: 'attach_file',
  pill: 'medication',
  plane: 'flight',
  play: 'play_arrow',
  plus: 'add',
  rain: 'rainy',
  server: 'dns',
  'skip-back': 'skip_previous',
  'skip-forward': 'skip_next',
  sliders: 'tune',
  sparkles: 'auto_awesome',
  sun: 'light_mode',
  user: 'person',
  'user-check': 'how_to_reg',
  users: 'group',
  utensils: 'restaurant',
  volume: 'volume_up',
  wind: 'air',
};
/** Resolves a built-in Foundation token to a Material Symbols ligature. */
export function foundationIcon(name: unknown): string {
  if (
    typeof name !== 'string' ||
    !foundationSchema.$defs.IconToken.enum.includes(name)
  )
    return '';
  const key = name.slice(9);
  return aliases[key] ?? key.replaceAll('-', '_');
}
/** Maps a Foundation shape token to a CSS corner radius. */
export function foundationShape(value: unknown): string | undefined {
  if (value === 'sys-shape-none') return '0';
  if (value === 'sys-shape-full') return '999px';
  if (
    typeof value === 'string' &&
    foundationSchema.$defs.ShapeToken.enum.includes(value)
  )
    return 'var(--a2ui-shape-' + value.slice(10) + ')';
  return undefined;
}
const roles: Record<string, string> = {
  background: 'surface',
  foreground: 'on-surface',
  'foreground-muted': 'on-surface-variant',
  'surface-muted': 'surface-variant',
  brand: 'primary',
  'brand-foreground': 'on-primary',
  'primary-foreground': 'on-primary',
};
const accents: Record<string, string> = {
  info: '#1959ab',
  success: '#167047',
  warning: '#855100',
  danger: '#b91c1c',
};
/** Maps an allowed Foundation color to a CSS color or Threadplane token. */
export function foundationColor(value: unknown): string | undefined {
  if (
    typeof value === 'string' &&
    foundationSchema.$defs.ColorToken.enum.includes(value)
  ) {
    const key = value.slice(10);
    const tone = accents[key.split('-')[0]];
    const fallback = tone
      ? ', ' + (key.endsWith('-foreground') ? '#fff' : tone)
      : '';
    return 'var(--a2ui-' + (roles[key] ?? key) + fallback + ')';
  }
  if (value && typeof value === 'object') {
    const { lightMode, darkMode } = value as Record<string, unknown>;
    const hex = (v: unknown) =>
      typeof v === 'string' && /^#[\da-f]{6}(?:[\da-f]{2})?$/i.test(v);
    if (hex(lightMode))
      return hex(darkMode)
        ? 'light-dark(' + lightMode + ', ' + darkMode + ')'
        : String(lightMode);
  }
  return undefined;
}
