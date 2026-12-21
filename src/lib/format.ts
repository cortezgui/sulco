const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MONTHS_LONG = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** Interpreta 'YYYY-MM-DD' como data UTC (evita deslocamento de fuso). */
export function parseDateOnly(value: string): Date {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y || 1970, (m || 1) - 1, d || 1));
}

export function formatFullDate(value?: string | null): string {
  if (!value) return 'Data não disponível';
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return value;
  return `${d} de ${MONTHS_LONG[m - 1]} de ${y}`;
}

export function formatShortDate(value?: string | null): string {
  if (!value) return '—';
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return value;
  return `${d} ${MONTHS_SHORT[m - 1]} ${y}`;
}

export function formatDayMonth(value?: string | null): string {
  if (!value) return '—';
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return value;
  return `${d} de ${MONTHS_LONG[m - 1]}`;
}

export function formatMonthYear(value?: string | null): string {
  if (!value) return '';
  const [y, m] = value.slice(0, 10).split('-').map(Number);
  if (!y || !m) return value;
  return `${MONTHS_LONG[m - 1]} de ${y}`;
}

export function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function toDateInputValue(iso: string): string {
  return iso.slice(0, 10);
}

export function relativeTime(iso?: string | null): string {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const diff = Date.now() - then;
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'agora mesmo';
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'ontem';
  if (days < 30) return `há ${days} dias`;
  const months = Math.floor(days / 30);
  if (months === 1) return 'há 1 mês';
  if (months < 12) return `há ${months} meses`;
  const years = Math.floor(days / 365);
  return years <= 1 ? 'há 1 ano' : `há ${years} anos`;
}

/** "há 3 dias" para datas YYYY-MM-DD (audições). */
export function relativeDay(isoDate?: string | null): string {
  if (!isoDate) return '';
  const then = parseDateOnly(isoDate).getTime();
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((today - then) / 86400000);
  if (days <= 0) return 'hoje';
  if (days === 1) return 'ontem';
  if (days < 30) return `há ${days} dias`;
  const months = Math.floor(days / 30);
  if (months < 12) return months === 1 ? 'há 1 mês' : `há ${months} meses`;
  const years = Math.floor(days / 365);
  return years <= 1 ? 'há 1 ano' : `há ${years} anos`;
}

export function formatNumber(value: number | null | undefined): string {
  if (value == null) return '0';
  return new Intl.NumberFormat('pt-BR').format(value);
}

export function formatRating(value: number | null | undefined): string {
  if (value == null) return '—';
  return value.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
}

export function ratingDescriptor(value: number | null | undefined): string {
  if (value == null) return 'Sem nota';
  if (value >= 4.5) return 'Obra-prima';
  if (value >= 4) return 'Excelente';
  if (value >= 3.5) return 'Muito bom';
  if (value >= 3) return 'Bom';
  if (value >= 2) return 'Regular';
  if (value >= 1) return 'Fraco';
  return 'Não recomendo';
}

/** Duração curta para faixas: "4:32" ou "1:02:10". */
export function formatTrackDuration(ms: number | null | undefined): string {
  if (ms == null) return '—';
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Duração legível de álbum: "46 min" ou "1 h 34 min". */
export function formatDuration(ms: number | null | undefined): string {
  if (ms == null || ms <= 0) return '—';
  const totalMinutes = Math.round(ms / 60000);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${m} min`;
}

export function plural(count: number, singular: string, pluralForm: string): string {
  return `${formatNumber(count)} ${count === 1 ? singular : pluralForm}`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export const COUNTRY_NAMES: Record<string, string> = {
  US: 'Estados Unidos',
  GB: 'Reino Unido',
  BR: 'Brasil',
  JP: 'Japão',
  DE: 'Alemanha',
  FR: 'França',
  CA: 'Canadá',
  AU: 'Austrália',
  ES: 'Espanha',
  AR: 'Argentina',
  MX: 'México',
  IS: 'Islândia',
  SE: 'Suécia',
  XW: 'Mundial',
  XE: 'Europa',
};

export function countryName(code?: string | null): string {
  if (!code) return 'Não disponível';
  return COUNTRY_NAMES[code] ?? code;
}

export function clampText(text: string, max = 180): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}
