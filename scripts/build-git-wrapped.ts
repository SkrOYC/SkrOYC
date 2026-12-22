#!/usr/bin/env bun
/**
 * Builds a data-driven Git Wrapped summary card SVG.
 *
 * Usage:
 *   bun scripts/build-git-wrapped.ts --out assets/git-wrapped.svg
 *   bun scripts/build-git-wrapped.ts --username SkrOYC --year 2026 --out assets/git-wrapped.svg
 */

const API_BASE = "https://git-wrapped.com/api/github/wrapped";
const USER_AGENT = "git-wrapped-svg/1.0 (+https://github.com/SkrOYC/SkrOYC)";
const W = 1200;
const H = 630;

const COLOR = {
  ink: "#0B0B0B",
  paper: "#F6F4EE",
  lime: "#D4FF3F",
  pink: "#FF4FB0",
  lilac: "#C9B3FF",
  tangerine: "#FF6A1F",
  cobalt: "#2E3BFF",
} as const;

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
interface Theme {
  name: "light" | "dark";
  bg: string;
  fg: string;
  pillBg: string;
  pillFg: string;
  card: {
    commits: { bg: string; fg: string };
    streak: { bg: string; fg: string };
    month: { bg: string; fg: string };
    day: { bg: string; fg: string };
    stars: { bg: string; fg: string };
  };
  barInactive: string;
  heatmap: string[];
  languageColors: string[];
}

const THEMES: Record<"light" | "dark", Theme> = {
  dark: {
    name: "dark",
    bg: COLOR.ink,
    fg: COLOR.paper,
    pillBg: COLOR.paper,
    pillFg: COLOR.ink,
    card: {
      commits: { bg: COLOR.lime, fg: COLOR.ink },
      streak: { bg: COLOR.pink, fg: COLOR.ink },
      month: { bg: COLOR.lilac, fg: COLOR.ink },
      day: { bg: COLOR.tangerine, fg: COLOR.ink },
      stars: { bg: COLOR.cobalt, fg: COLOR.paper },
    },
    barInactive: "#8EAA2D",
    heatmap: ["#112414", "#194821", "#226F2F", "#2EA141", "#39D353"],
    languageColors: [COLOR.lime, COLOR.pink, COLOR.lilac, COLOR.tangerine, COLOR.cobalt],
  },
  light: {
    name: "light",
    bg: COLOR.paper,
    fg: COLOR.ink,
    pillBg: COLOR.ink,
    pillFg: COLOR.paper,
    card: {
      commits: { bg: COLOR.cobalt, fg: COLOR.paper },
      streak: { bg: COLOR.pink, fg: COLOR.ink },
      month: { bg: COLOR.lime, fg: COLOR.ink },
      day: { bg: COLOR.tangerine, fg: COLOR.ink },
      stars: { bg: COLOR.lilac, fg: COLOR.ink },
    },
    barInactive: "#747CF9",
    heatmap: ["#D9D7D2", "#AFADA9", "#81807D", "#464544", "#0B0B0B"],
    languageColors: [COLOR.cobalt, COLOR.pink, COLOR.lime, COLOR.tangerine, COLOR.lilac],
  },
};

// Ink metrics for the Archivo display/body face, matching the wrapped card renderer.
const DISPLAY_WIDTHS = [
  290,391,598,773,747,1166,1065,324,389,389,431,750,381,416,381,309,811,731,809,813,819,813,815,755,828,815,371,381,750,750,750,743,1240,954,930,939,933,860,807,1012,1009,395,764,988,786,1178,1007,1008,865,1008,943,882,877,989,938,1230,961,966,877,389,309,389,750,679,356,808,795,809,795,811,526,798,788,344,342,773,344,1201,788,810,795,795,515,747,545,788,750,1167,831,750,685,389,292,389,750,
];
const BODY_WIDTHS = [
  212,323,483,651,605,1014,853,266,374,374,412,667,324,350,324,303,657,641,657,658,657,658,659,646,661,658,336,337,667,667,667,632,1054,784,779,790,791,732,672,855,827,338,651,806,649,960,827,850,731,850,787,731,710,820,764,1026,777,769,717,365,303,365,667,558,273,648,659,644,659,651,378,659,654,294,291,635,294,983,654,665,659,659,421,605,408,654,600,903,642,600,560,386,271,386,667,
];

interface WrappedData {
  username: string;
  name?: string;
  avatarUrl: string;
  year: number;
  calendar: { date: string; count: number; weekday: number }[];
  stars: number;
  languages: { name: string; size: number }[];
}

function charAdvance(ch: string, font: "display" | "body" | "mono"): number {
  const cp = ch.codePointAt(0) ?? 0;
  if (cp >= 11904) return 1;
  if (font === "mono") return 0.6;
  const table = font === "display" ? DISPLAY_WIDTHS : BODY_WIDTHS;
  if (cp >= 32 && cp < 127) return table[cp - 32]! / 1000;
  if (ch === "—") return (font === "display" ? 1250 : 1050) / 1000;
  if (ch === "…") return (font === "display" ? 1141 : 996) / 1000;
  if (ch === "·") return (font === "display" ? 418 : 350) / 1000;
  return (font === "display" ? 1010 : 830) / 1000;
}

function textUnits(text: string, font: "display" | "body" | "mono", letterSpacingEm = 0): number {
  let units = 0;
  for (const ch of text) units += charAdvance(ch, font) + letterSpacingEm;
  return units;
}

function fitFontSize(
  text: string,
  font: "display" | "body" | "mono",
  maxWidth: number,
  maxSize: number,
  minSize: number,
  letterSpacingEm = 0,
): number {
  const units = textUnits(text, font, letterSpacingEm);
  const fitted = units > 0 ? Math.floor((0.99 * maxWidth) / units * 2) / 2 : maxSize;
  return Math.max(minSize, Math.min(maxSize, fitted));
}

function languagePercents(languages: { name: string; size: number }[]): { name: string; percent: number }[] {
  const sorted = [...languages].filter((l) => l.size > 0).sort((a, b) => b.size - a.size);
  const top = sorted.slice(0, 5);
  const total = top.reduce((sum, l) => sum + l.size, 0);
  if (total === 0) return [];
  const kept = top.filter((l, i) => i === 0 || l.size / total >= 0.01);
  const keptTotal = kept.reduce((sum, l) => sum + l.size, 0);
  const exact = kept.map((l) => (l.size / keptTotal) * 100);
  const floors = exact.map(Math.floor);
  let remaining = 100 - floors.reduce((a, b) => a + b, 0);
  const remainders = exact
    .map((v, i) => ({ i, rem: v - Math.floor(v) }))
    .sort((a, b) => b.rem - a.rem);
  for (const { i } of remainders) {
    if (remaining <= 0) break;
    floors[i]!++;
    remaining--;
  }
  return kept.map((l, i) => ({ name: l.name, percent: floors[i]! }));
}

function computeSummary(data: WrappedData) {
  const monthly = Array(12).fill(0) as number[];
  const weekday = Array(7).fill(0) as number[];
  let totalCommits = 0;
  for (const day of data.calendar) {
    const month = Number(day.date.slice(5, 7)) - 1;
    if (month >= 0 && month < 12) monthly[month]! += day.count;
    if (day.weekday >= 0 && day.weekday < 7) weekday[day.weekday]! += day.count;
    totalCommits += day.count;
  }
  const maxIndex = (values: number[]) => {
    let best = 0;
    for (let i = 1; i < values.length; i++) if (values[i]! > values[best]!) best = i;
    return best;
  };
  let streak = 0;
  let longestStreak = 0;
  for (const day of data.calendar) {
    if (day.count > 0) {
      streak++;
      longestStreak = Math.max(longestStreak, streak);
    } else {
      streak = 0;
    }
  }
  const rankPercent = totalCommits >= 5000 ? 0.5 : totalCommits >= 2000 ? 1 : totalCommits >= 1000 ? 2 : totalCommits >= 500 ? 5 : totalCommits >= 200 ? 20 : totalCommits >= 50 ? 50 : 80;
  const power = totalCommits >= 9000 ? "God Mode" : totalCommits >= 4000 ? "Super Saiyan" : totalCommits >= 2000 ? "Sage Mode" : totalCommits >= 1000 ? "Elite Class" : totalCommits >= 500 ? "Ninja" : totalCommits >= 100 ? "Adventurer" : "Rookie";
  const bestMonthIndex = maxIndex(monthly);
  const bestDayIndex = maxIndex(weekday);
  return {
    totalCommits,
    monthly,
    bestMonthIndex,
    bestMonthName: MONTHS[bestMonthIndex]!,
    bestDayName: WEEKDAYS[bestDayIndex]!.slice(0, 3),
    longestStreak,
    rankPercent,
    rankLabel: `Top ${rankPercent}%`,
    power,
    languages: languagePercents(data.languages),
  };
}

function escapeXml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function fmt(n: number): string {
  return n.toLocaleString("en-US");
}

function f(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function dateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function buildHeatmap(data: WrappedData, x0: number, y0: number, width: number, height: number, colors: string[]): string {
  const year = data.year;
  const byDate = new Map(data.calendar.map((d) => [d.date, d.count]));
  const jan1 = new Date(Date.UTC(year, 0, 1));
  const firstWeekday = jan1.getUTCDay();
  const daysInYear = (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)) ? 366 : 365;
  const weeks = Math.ceil((firstWeekday + daysInYear) / 7);
  const nonzero = data.calendar.map((d) => d.count).filter((c) => c > 0).sort((a, b) => a - b);
  const q = (p: number) => nonzero.length ? nonzero[Math.floor(nonzero.length * p)]! : 0;
  const q1 = q(0.25);
  const q2 = q(0.5);
  const q3 = q(0.75);
  const start = new Date(jan1);
  start.setUTCDate(start.getUTCDate() - firstWeekday);
  const cellW = (width - (weeks - 1) * 2) / weeks;
  const cellH = cellW;
  const gapX = 2;
  const gapY = 2;
  const cells: string[] = [];
  for (let c = 0; c < weeks; c++) {
    for (let r = 0; r < 7; r++) {
      const d = new Date(start);
      d.setUTCDate(start.getUTCDate() + c * 7 + r);
      const key = dateKey(d);
      const count = byDate.get(key) ?? 0;
      const level = count === 0 ? 0 : count <= q1 ? 1 : count <= q2 ? 2 : count <= q3 ? 3 : 4;
      const x = x0 + c * (cellW + gapX);
      const y = y0 + r * (cellH + gapY);
      cells.push(`<rect x="${f(x)}" y="${f(y)}" width="${f(cellW)}" height="${f(cellH)}" rx="1" fill="${colors[level]}"/>`);
    }
  }
  return `<g id="heatmap">${cells.join("")}</g>`;
}

function buildCard(x: number, y: number, w: number, h: number, fill: string, rx = 24): string {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>`;
}

function buildSvg(
  data: WrappedData,
  summary: ReturnType<typeof computeSummary>,
  avatarDataUri: string,
  fontCss: string,
  theme: Theme,
): string {
  const display = `'GW Archivo', 'Archivo Expanded', Archivo, sans-serif`;
  const body = `'GW Archivo', Archivo, 'Archivo Expanded', sans-serif`;
  const mono = `'GW Mono', 'JetBrains Mono', monospace`;

  // --- left column ---
  const pillText = summary.rankLabel; // e.g. "Top 0.5%"
  const pillFontSize = 19;
  const pillAdvance = textUnits(pillText, "mono") * pillFontSize;
  const pillW = Math.ceil(pillAdvance + 32);
  const pillX = 162;
  const pillY = 72;
  const pillTextX = pillX + pillW / 2;

  // --- commits card ---
  const commitsText = fmt(summary.totalCommits);
  const commitsFontSize = fitFontSize(commitsText, "display", 343, 80, 24, 0) + 0.25;

  // --- streak card ---
  const streakText = fmt(summary.longestStreak);
  const streakFontSize = fitFontSize(streakText, "display", 232, 100, 24, 0);

  // --- bottom cards ---
  const monthText = summary.bestMonthName;
  const monthFontSize = fitFontSize(monthText, "display", 212, 56, 16, 0);
  const dayText = summary.bestDayName;
  const dayFontSize = fitFontSize(dayText, "display", 156, 56, 16, 0);
  const starsText = fmt(data.stars);
  const starsFontSize = fitFontSize(starsText, "display", 156, 56, 16, 0);

  // --- commits bars ---
  const maxMonth = Math.max(1, ...summary.monthly);
  const barInnerX = 504;
  const barInnerW = 342;
  const barW = (barInnerW - 11 * 4) / 12;
  const bars: string[] = [];
  for (let i = 0; i < 12; i++) {
    const h = Math.max(5, Math.round((summary.monthly[i]! / maxMonth) * 52));
    const x = barInnerX + i * (barW + 4);
    const fill = i === summary.bestMonthIndex ? theme.card.commits.fg : theme.barInactive;
    bars.push(`<rect x="${f(x)}" y="${f(256 - h)}" width="${f(barW)}" height="${h}" rx="3" fill="${fill}"/>`);
  }

  // --- language bar + legend ---
  const langColors = theme.languageColors;
  let barCursor = 480;
  const barRects: string[] = [];
  for (let i = 0; i < summary.languages.length; i++) {
    const lang = summary.languages[i]!;
    const segW = (lang.percent / 100) * 680;
    barRects.push(`<rect x="${f(barCursor)}" y="532" width="${f(segW)}" height="26" fill="${langColors[i % langColors.length]}"/>`);
    barCursor += segW;
  }
  let legendCursor = 480;
  const legendItems: string[] = [];
  for (let i = 0; i < summary.languages.length; i++) {
    const lang = summary.languages[i]!;
    const color = langColors[i % langColors.length]!;
    const text = `${lang.name} ${lang.percent}%`;
    legendItems.push(
      `<g>` +
        `<rect x="${f(legendCursor)}" y="573" width="13" height="13" rx="3" fill="${color}"/>` +
        `<text x="${f(legendCursor + 20)}" y="585.5" font-family="${mono}" font-size="15" font-weight="700" fill="${theme.fg}">${escapeXml(text)}</text>` +
      `</g>`,
    );
    legendCursor += 13 + 7 + text.length * 9 + 18;
  }

  // --- title / power ---
  const titleText = `${summary.languages[0]?.name ?? "Commits"} · ${summary.power}`;

  const creemPaths = [
    "M21.1102 11C23.1187 11.0001 24.9669 12.0982 25.9281 13.8619L50.2059 58.4106C51.5699 60.9134 54.7048 61.8368 57.2077 60.473C59.7108 59.109 60.6342 55.9742 59.2701 53.4712L40.5466 19.113C38.554 15.4566 41.2004 11 45.3645 11H102.806C106.885 11 109.539 15.2933 107.715 18.9416L64.0579 106.254C62.0356 110.298 56.2654 110.298 54.2431 106.254L10.5863 18.9416C8.76212 15.2933 11.4156 11 15.4946 11H21.1102Z",
    "M168.999 23.8623C187.739 23.8623 205.01 30.549 210.555 47.9813C211.513 50.9909 209.059 53.8237 205.901 53.8237H191.756C189.381 53.8237 187.381 52.1729 186.465 49.9822C183.748 43.4871 178.507 39.7885 168.999 39.7885C155.562 39.7887 149.39 47.8513 149.39 60.0944C149.39 72.437 155.562 80.4994 168.999 80.4995C178.507 80.4995 183.748 76.8017 186.465 70.3067C187.381 68.1161 189.381 66.4652 191.756 66.4652H205.901C209.059 66.4652 211.513 69.298 210.555 72.3077C205.01 89.7397 187.738 96.4258 168.999 96.4258C146.305 96.4256 125.501 86.7706 125.501 60.0944C125.501 33.5178 146.305 23.8624 168.999 23.8623Z",
    "M361.834 25.2607C364.686 25.2607 366.998 27.5723 366.998 30.4241V36.2222C366.998 39.074 364.686 41.3856 361.834 41.3856H326.591C323.898 41.3856 321.714 43.5697 321.714 46.2634C321.714 48.957 323.898 51.1404 326.591 51.1404H361.798C364.649 51.1406 366.961 53.4522 366.961 56.3038V62.1019C366.961 64.9536 364.65 67.266 361.798 67.2661H326.878C324.026 67.2661 321.714 69.5777 321.714 72.4295V73.7478C321.714 76.5996 324.026 78.912 326.878 78.912H361.731C364.582 78.912 366.894 81.2236 366.894 84.0754V89.7742C366.894 92.6258 364.582 94.9375 361.731 94.9375H303.286C300.435 94.9373 298.123 92.6257 298.123 89.7742V30.4241C298.123 27.5725 300.435 25.261 303.286 25.2607H361.834Z",
    "M264.334 25.2607C283.545 25.2607 294.097 34.1193 294.097 48.3531C294.097 56.5051 290.888 62.3997 285.343 66.3113C282.698 68.1774 281.484 71.7771 283.236 74.4996L293.686 90.7405C294.852 92.553 293.55 94.9375 291.395 94.9375H273.864C272.084 94.9374 270.431 94.0205 269.487 92.5119L258.386 74.7673C257.442 73.2586 255.788 72.3426 254.008 72.3426H243.519C240.667 72.3426 238.355 74.6542 238.355 77.5059V89.7742C238.355 92.6258 236.043 94.9375 233.191 94.9375H219.928C217.076 94.9375 214.765 92.6258 214.765 89.7742V30.4241C214.765 27.5723 217.076 25.2607 219.928 25.2607H264.334ZM243.519 41.3856C240.667 41.3856 238.355 43.6973 238.355 46.5489V51.2521C238.355 54.1039 240.667 56.4163 243.519 56.4164H260.95C267.918 56.4164 270.107 52.8323 270.107 48.3531C270.107 43.7745 267.221 41.3856 260.95 41.3856H243.519Z",
    "M440.873 30.4241C440.873 27.5723 438.561 25.2607 435.709 25.2607H377.161C374.31 25.261 371.998 27.5725 371.998 30.4241V89.7742C371.998 92.6257 374.31 94.9373 377.161 94.9375H435.606C438.457 94.9375 440.769 92.6258 440.769 89.7742V84.0754C440.769 81.2236 438.457 78.912 435.606 78.912H400.753C397.901 78.912 395.589 76.5996 395.589 73.7478V72.4295C395.589 69.5777 397.901 67.2661 400.753 67.2661H435.673C438.525 67.266 440.836 64.9536 440.836 62.1019V56.3038C440.836 53.4522 438.524 51.1406 435.673 51.1404H400.466C397.773 51.1404 395.589 48.957 395.589 46.2634C395.589 43.5697 397.773 41.3856 400.466 41.3856H435.709C438.561 41.3856 440.873 39.074 440.873 36.2222V30.4241Z",
    "M481.537 28.69C480.804 26.6337 478.856 25.2609 476.673 25.2607H451.037C448.186 25.2607 445.873 27.5724 445.873 30.4241V89.7742C445.873 92.6259 448.186 94.9375 451.037 94.9375H464.3C467.152 94.9375 469.464 92.626 469.465 89.7742V78.5397C469.465 72.7765 477.476 71.3449 479.472 76.7515L484.94 91.5624C485.689 93.5906 487.623 94.9375 489.785 94.9375H503.492C505.654 94.9375 507.587 93.5906 508.336 91.5624L513.804 76.7515C515.8 71.3449 523.811 72.7765 523.812 78.5397V89.7742C523.812 92.6259 526.124 94.9375 528.976 94.9375H542.239C545.091 94.9375 547.402 92.6259 547.402 89.7742V30.4241C547.402 27.5724 545.091 25.2607 542.239 25.2607H516.603C514.42 25.2609 512.473 26.6337 511.739 28.69L501.502 57.4066C499.872 61.9792 493.404 61.9791 491.774 57.4066L481.537 28.69Z",
  ];

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeXml(`${data.username}'s ${data.year} GitHub Wrapped`)}">
  <defs>
    <style>${fontCss}</style>
    <clipPath id="avatar-clip"><rect x="40" y="40" width="104" height="104" rx="16"/></clipPath>
    <clipPath id="lang-bar-clip"><rect x="480" y="532" width="680" height="26" rx="13"/></clipPath>
  </defs>
  <rect width="${W}" height="${H}" fill="${theme.bg}"/>

  <g clip-path="url(#avatar-clip)">
    <image x="40" y="40" width="104" height="104" href="${avatarDataUri}" preserveAspectRatio="xMidYMid slice"/>
  </g>
  <rect x="${pillX}" y="${pillY}" width="${pillW}" height="40" rx="20" fill="${theme.pillBg}"/>
  <text x="${f(pillTextX)}" y="98" text-anchor="middle" font-family="${mono}" font-size="${pillFontSize}" font-weight="700" fill="${theme.pillFg}">${escapeXml(pillText)}</text>

  <text x="40" y="226.5" font-family="${display}" font-size="82" font-weight="900" font-stretch="125%" letter-spacing="${-0.05 * 82}" fill="${theme.fg}">My</text>
  <text x="40" y="301.5" font-family="${display}" font-size="82" font-weight="900" font-stretch="125%" letter-spacing="${-0.05 * 82}" fill="${theme.fg}">${data.year}</text>
  <text x="40" y="354" font-family="${mono}" font-size="24" font-weight="700" fill="${theme.fg}">@${escapeXml(data.username)}</text>

  ${buildHeatmap(data, 40, 489, 400, 51, theme.heatmap)}

  <!-- footer brand -->
  <rect x="40" y="567" width="18" height="18" rx="4" fill="${theme.fg}"/>
  <text x="68.5" y="584" font-family="${mono}" font-size="21.5" font-weight="700" letter-spacing="0.4945" fill="${theme.fg}">git-wrapped.com</text>
  <text x="286" y="580" font-family="${mono}" font-size="12" font-weight="700" letter-spacing="${0.05 * 12}" fill="${theme.fg}" opacity="0.65">POWERED BY</text>
  <g transform="translate(371 568) scale(${15 / 121})" fill="${theme.fg}">
    ${creemPaths.map((d) => `<path d="${d}"/>`).join("")}
  </g>

  <!-- commits card -->
  ${buildCard(480, 40, 390, 236, theme.card.commits.bg)}
  <text x="504" y="77" font-family="${mono}" font-size="16" font-weight="700" letter-spacing="${0.14 * 16}" fill="${theme.card.commits.fg}">COMMITS</text>
  <text x="504" y="161.5" font-family="${display}" font-size="${commitsFontSize}" font-weight="900" font-stretch="125%" letter-spacing="${-0.05 * commitsFontSize}" fill="${theme.card.commits.fg}">${escapeXml(commitsText)}</text>
  <g id="month-bars">${bars.join("")}</g>

  <!-- streak card -->
  ${buildCard(884, 40, 276, 236, theme.card.streak.bg)}
  <text x="908" y="77" font-family="${mono}" font-size="16" font-weight="700" letter-spacing="${0.14 * 16}" fill="${theme.card.streak.fg}">STREAK</text>
  <text x="908" y="208.5" font-family="${display}" font-size="${streakFontSize}" font-weight="900" font-stretch="125%" letter-spacing="${-0.04 * streakFontSize}" fill="${theme.card.streak.fg}">${escapeXml(streakText)}</text>
  <text x="908" y="248.8" font-family="${body}" font-size="23.2" font-weight="800" font-stretch="105%" letter-spacing="${-0.005 * 23.2}" fill="${theme.card.streak.fg}">days in a row</text>

  <!-- best month card -->
  ${buildCard(480, 290, 244, 150, theme.card.month.bg)}
  <text x="502" y="325" font-family="${mono}" font-size="16" font-weight="700" letter-spacing="${0.14 * 16}" fill="${theme.card.month.fg}">BEST MONTH</text>
  <text x="502" y="413.6" font-family="${display}" font-size="${monthFontSize}" font-weight="900" font-stretch="125%" letter-spacing="${-0.04 * monthFontSize}" fill="${theme.card.month.fg}">${escapeXml(monthText)}</text>

  <!-- best day card -->
  ${buildCard(738, 290, 204, 150, theme.card.day.bg)}
  <text x="760" y="325" font-family="${mono}" font-size="16" font-weight="700" letter-spacing="${0.14 * 16}" fill="${theme.card.day.fg}">BEST DAY</text>
  <text x="760" y="409.6" font-family="${display}" font-size="${dayFontSize}" font-weight="900" font-stretch="125%" letter-spacing="${-0.04 * dayFontSize}" fill="${theme.card.day.fg}">${escapeXml(dayText)}</text>

  <!-- stars card -->
  ${buildCard(956, 290, 204, 150, theme.card.stars.bg)}
  <text x="978" y="325" font-family="${mono}" font-size="16" font-weight="700" letter-spacing="${0.14 * 16}" fill="${theme.card.stars.fg}">STARS</text>
  <text x="978" y="409.2" font-family="${display}" font-size="${starsFontSize}" font-weight="900" font-stretch="125%" letter-spacing="${-0.03 * starsFontSize}" fill="${theme.card.stars.fg}">${escapeXml(starsText)}</text>

  <!-- languages -->
  <text x="480" y="515" font-family="${mono}" font-size="16" font-weight="700" letter-spacing="${0.14 * 16}" fill="${theme.fg}">LANGUAGES</text>
  <text x="1160" y="514.3" text-anchor="end" font-family="${display}" font-size="28" font-weight="900" font-stretch="125%" letter-spacing="${-0.036 * 28}" fill="${theme.fg}">${escapeXml(titleText)}</text>
  <g clip-path="url(#lang-bar-clip)">${barRects.join("")}</g>
  <g id="language-legend">${legendItems.join("")}</g>
</svg>
`;
}

function parseCli(argv: string[]): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      out[key] = next;
      i++;
    } else {
      out[key] = true;
    }
  }
  return out;
}

async function fetchWrapped(username: string, year: number): Promise<WrappedData> {
  const url = `${API_BASE}?username=${encodeURIComponent(username)}&year=${year}`;
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Git Wrapped API HTTP ${res.status}: ${await res.text()}`);
  return (await res.json()) as WrappedData;
}

async function fetchAvatar(avatarUrl: string): Promise<string> {
  const res = await fetch(avatarUrl, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Avatar HTTP ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  const type = (res.headers.get("content-type") ?? "image/jpeg").split(";")[0]!.trim();
  return `data:${type};base64,${Buffer.from(buf).toString("base64")}`;
}

async function main() {
  const args = parseCli(Bun.argv.slice(2));
  const username = typeof args.username === "string" ? args.username : "SkrOYC";
  const year = Number(typeof args.year === "string" ? args.year : new Date().getFullYear());
  const outDir = typeof args["out-dir"] === "string" ? args["out-dir"] : "assets";
  const data: WrappedData = typeof args["data-file"] === "string"
    ? (await Bun.file(args["data-file"]).json()) as WrappedData
    : await fetchWrapped(username, year);
  const avatarDataUri = typeof args["avatar-file"] === "string"
    ? `data:image/jpeg;base64,${Buffer.from(await Bun.file(args["avatar-file"]).bytes()).toString("base64")}`
    : await fetchAvatar(data.avatarUrl);

  const archivo = Buffer.from(await Bun.file("assets/fonts/archivo.woff2").bytes()).toString("base64");
  const mono = Buffer.from(await Bun.file("assets/fonts/jetbrains-mono.woff2").bytes()).toString("base64");
  const fontCss =
    `@font-face{font-family:'GW Archivo';font-style:normal;font-weight:100 900;font-stretch:62% 125%;src:url(data:font/woff2;base64,${archivo}) format('woff2');}` +
    `@font-face{font-family:'GW Mono';font-style:normal;font-weight:400 800;src:url(data:font/woff2;base64,${mono}) format('woff2');}`;

  const summary = computeSummary(data);
  const requestedTheme = typeof args.theme === "string" ? args.theme : null;
  const themeNames = (requestedTheme ? [requestedTheme] : ["light", "dark"]) as Array<keyof typeof THEMES>;
  const outputs = [];
  for (const themeName of themeNames) {
    const theme = THEMES[themeName];
    if (!theme) throw new Error(`Unknown theme "${themeName}". Expected light or dark.`);
    const outPath = typeof args.out === "string" && themeNames.length === 1
      ? args.out
      : `${outDir}/git-wrapped-${themeName}.svg`;
    const svg = buildSvg(data, summary, avatarDataUri, fontCss, theme);
    await Bun.write(outPath, svg);
    outputs.push({ theme: themeName, out: outPath, bytes: Buffer.byteLength(svg) });
  }
  console.log(JSON.stringify({ username: data.username, year: data.year, summary: { ...summary, monthly: undefined }, outputs }, null, 2));
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
