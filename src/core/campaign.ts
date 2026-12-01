import type { CampaignStatus } from './types.ts';

interface IctParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  msUtc: number;
}

function toIctParts(dateInput?: string | number | Date): IctParts {
  const date = dateInput instanceof Date ? dateInput : dateInput ? new Date(dateInput) : new Date();
  const msUtc = Number.isNaN(date.getTime()) ? Date.now() : date.getTime();
  // ICT is fixed UTC+7 (no DST in Vietnam)
  const ictDate = new Date(msUtc + 7 * 60 * 60 * 1000);
  return {
    year: ictDate.getUTCFullYear(),
    month: ictDate.getUTCMonth() + 1,
    day: ictDate.getUTCDate(),
    hour: ictDate.getUTCHours(),
    minute: ictDate.getUTCMinutes(),
    msUtc,
  };
}

function ictMidnightUtcMs(year: number, month: number, day: number): number {
  return Date.UTC(year, month - 1, day, 0, 0, 0) - 7 * 60 * 60 * 1000;
}

interface Milestone {
  name: string;
  tag: string;
  targetUtcMs: number;
  day: number;
  month: number;
}

function buildMonthMilestones(year: number, month: number): Milestone[] {
  const candidates: Array<{ day: number; name: string; tag: string }> = [
    { day: month, name: `Ngày Đôi ${month}.${month}`, tag: `sale_${month}_${month}` },
    { day: 15, name: `Sale Giữa Tháng 15.${month}`, tag: `sale_15_${month}` },
    { day: 25, name: `Sale Lương Về 25.${month}`, tag: `sale_25_${month}` },
  ];

  // Deduplicate if a date overlaps (never happens since months are 1..12 != 15, 25)
  return candidates
    .sort((a, b) => a.day - b.day)
    .map((m) => ({
      name: m.name,
      tag: m.tag,
      day: m.day,
      month,
      targetUtcMs: ictMidnightUtcMs(year, month, m.day),
    }));
}

export function evaluateShopeeCampaign(dateInput?: string | number | Date): CampaignStatus {
  const ict = toIctParts(dateInput);
  const currentMonthMilestones = buildMonthMilestones(ict.year, ict.month);
  const nextMonthYear = ict.month === 12 ? ict.year + 1 : ict.year;
  const nextMonth = ict.month === 12 ? 1 : ict.month + 1;
  const nextMonthMilestones = buildMonthMilestones(nextMonthYear, nextMonth);

  const todayMilestone = currentMonthMilestones.find((m) => m.day === ict.day) ?? null;
  const allMilestones = [...currentMonthMilestones, ...nextMonthMilestones];
  const upcoming = allMilestones.find((m) => m.targetUtcMs > ict.msUtc) ?? nextMonthMilestones[0];

  const diffHoursRaw = (upcoming.targetUtcMs - ict.msUtc) / (60 * 60 * 1000);
  const hoursUntilNext = Math.max(1, Math.ceil(diffHoursRaw));
  const showPreSaleAlert = diffHoursRaw > 0 && diffHoursRaw <= 48;
  const isSaleDayToday = todayMilestone !== null;
  const isMajorSaleWindow = isSaleDayToday || showPreSaleAlert;

  const campaignTag = isSaleDayToday
    ? todayMilestone.tag
    : showPreSaleAlert
      ? upcoming.tag
      : 'normal';

  const pad = (n: number) => String(n).padStart(2, '0');
  const ictDateLabel = `${ict.year}-${pad(ict.month)}-${pad(ict.day)} ${pad(ict.hour)}:${pad(ict.minute)} ICT`;

  const alertMarkdown = showPreSaleAlert
    ? `> *"⏰ **Mẹo săn Sale:** Chỉ còn ${hoursUntilNext} giờ nữa là đến Sale ${upcoming.name}. Bạn hãy bấm link bên dưới để **Thêm sẵn vào giỏ hàng ngay bây giờ** (khóa đúng shop chuẩn & chống hết hàng), sau đó canh 0h áp mã sàn để giảm thêm khoảng 10%–20%."*`
    : null;

  return {
    current_date_iso: new Date(ict.msUtc).toISOString(),
    ict_date_label: ictDateLabel,
    next_campaign_name: upcoming.name,
    hours_until_next: hoursUntilNext,
    is_sale_day_today: isSaleDayToday,
    is_major_sale_window: isMajorSaleWindow,
    show_pre_sale_alert: showPreSaleAlert,
    campaign_tag: campaignTag,
    alert_markdown: alertMarkdown,
  };
}
