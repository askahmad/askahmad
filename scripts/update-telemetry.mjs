import fs from "node:fs";
import path from "node:path";

const USERNAME = process.env.GITHUB_USERNAME || "askahmad";
const TOKEN = process.env.GITHUB_TOKEN || "";

const LANG_COLORS = {
  TypeScript: "#38BDF8",
  JavaScript: "#FACC15",
  Dart: "#00F5FF",
  Python: "#A855F7",
  CSS: "#EC4899",
  HTML: "#F97316",
  SCSS: "#F43F5E",
  Shell: "#10B981",
  Other: "#94A3B8",
};

function esc(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function truncate(str, max = 56) {
  if (!str) return "";
  return str.length > max ? str.slice(0, max - 1) + "…" : str;
}

function formatDate(iso) {
  if (!iso) return "recent";
  const d = new Date(iso);
  return d.toISOString().slice(0, 10);
}

async function fetchGitHubData() {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "askahmad-neon-telemetry",
  };
  if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;

  // 1. User profile
  const userRes = await fetch(`https://api.github.com/users/${USERNAME}`, { headers });
  if (!userRes.ok) throw new Error(`User API failed: ${userRes.status}`);
  const user = await userRes.json();

  // 2. Repositories (public, up to 100)
  const reposRes = await fetch(
    `https://api.github.com/users/${USERNAME}/repos?per_page=100&sort=updated`,
    { headers }
  );
  const repos = reposRes.ok ? await reposRes.json() : [];

  let totalStars = 0;
  const langMap = {};
  for (const r of repos) {
    if (r.fork) continue;
    totalStars += r.stargazers_count || 0;
    if (r.language) {
      langMap[r.language] = (langMap[r.language] || 0) + Math.max(r.size || 1, 1);
    }
  }

  // 3. GraphQL contributions count (if token available)
  let contributions = 657;
  if (TOKEN) {
    try {
      const gqlRes = await fetch("https://api.github.com/graphql", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `query($login: String!) {
            user(login: $login) {
              contributionsCollection {
                contributionCalendar { totalContributions }
              }
            }
          }`,
          variables: { login: USERNAME },
        }),
      });
      if (gqlRes.ok) {
        const gql = await gqlRes.json();
        const total =
          gql?.data?.user?.contributionsCollection?.contributionCalendar?.totalContributions;
        if (typeof total === "number" && total > 0) contributions = total;
      }
    } catch {
      // keep fallback
    }
  }

  // 4. Recent public events
  const eventsRes = await fetch(
    `https://api.github.com/users/${USERNAME}/events/public?per_page=30`,
    { headers }
  );
  const rawEvents = eventsRes.ok ? await eventsRes.json() : [];
  const activities = [];
  for (const ev of rawEvents) {
    if (activities.length >= 5) break;
    const repoName = ev.repo?.name?.replace(`${USERNAME}/`, "") || "repo";
    const date = formatDate(ev.created_at);
    if (ev.type === "PushEvent") {
      const msg = ev.payload?.commits?.[0]?.message?.split("\n")[0] || "Pushed updates";
      activities.push({ tag: "PUSH", color: "#00F5FF", bg: "#082F49", repo: repoName, detail: msg, date });
    } else if (ev.type === "CreateEvent") {
      const refType = ev.payload?.ref_type || "repository";
      activities.push({ tag: "INIT", color: "#34D399", bg: "#064E3B", repo: repoName, detail: `Created ${refType}`, date });
    } else if (ev.type === "PullRequestEvent") {
      const title = ev.payload?.pull_request?.title || "Pull request updated";
      activities.push({ tag: "PR", color: "#C084FC", bg: "#2E1065", repo: repoName, detail: title, date });
    } else if (ev.type === "ReleaseEvent") {
      const tag = ev.payload?.release?.tag_name || "new release";
      activities.push({ tag: "SHIP", color: "#FBBF24", bg: "#451A03", repo: repoName, detail: `Released ${tag}`, date });
    } else if (ev.type === "WatchEvent") {
      activities.push({ tag: "STAR", color: "#FB7185", bg: "#4C0519", repo: ev.repo?.name || repoName, detail: "Starred repository", date });
    }
  }

  // Compute top 5 languages
  const totalWeight = Object.values(langMap).reduce((a, b) => a + b, 0) || 1;
  const topLangs = Object.entries(langMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, val]) => ({
      name,
      pct: Math.max(1, Math.round((val / totalWeight) * 100)),
      color: LANG_COLORS[name] || LANG_COLORS.Other,
    }));

  return {
    contributions,
    publicRepos: user.public_repos ?? repos.length,
    totalStars,
    followers: user.followers ?? 0,
    topLangs: topLangs.length
      ? topLangs
      : [
          { name: "JavaScript", pct: 46, color: "#FACC15" },
          { name: "TypeScript", pct: 26, color: "#38BDF8" },
          { name: "Dart", pct: 18, color: "#00F5FF" },
          { name: "CSS", pct: 6, color: "#EC4899" },
          { name: "HTML", pct: 4, color: "#F97316" },
        ],
    activities: activities.length
      ? activities
      : [
          { tag: "SHIP", color: "#00F5FF", bg: "#082F49", repo: "askahmad", detail: "Launched custom Neon Modern GitHub profile HUD", date: formatDate(new Date().toISOString()) },
          { tag: "PUSH", color: "#C084FC", bg: "#2E1065", repo: "SKILVEX-Studio", detail: "Updated AI agent skills router & playbooks", date: formatDate(new Date().toISOString()) },
          { tag: "PUSH", color: "#34D399", bg: "#064E3B", repo: "inzaish-collection-", detail: "Refined luxury e-commerce storefront UI", date: formatDate(new Date().toISOString()) },
          { tag: "PUSH", color: "#FBBF24", bg: "#451A03", repo: "Habit-Tracker", detail: "Enhanced RPG habit streaks & focus timer", date: formatDate(new Date().toISOString()) },
          { tag: "PUSH", color: "#FB7185", bg: "#4C0519", repo: "Learnozi_app", detail: "Improved AI flashcards & study planner flow", date: formatDate(new Date().toISOString()) },
        ],
    syncedAt: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC",
  };
}

function renderTelemetrySVG(data) {
  const barWidth = 510;
  let offset = 0;
  const barSegments = data.topLangs
    .map((l, idx) => {
      const w =
        idx === data.topLangs.length - 1
          ? Math.max(12, barWidth - offset)
          : Math.max(16, Math.round((l.pct / 100) * barWidth));
      const seg = `<rect x="${offset}" y="0" width="${Math.max(w - 3, 6)}" height="12" rx="4" fill="${l.color}"/>`;
      offset += w;
      return seg;
    })
    .join("\n      ");

  const legendRows = data.topLangs
    .map((l, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = col * 260;
      const y = row * 34;
      return `<g transform="translate(${x}, ${y})">
        <circle cx="6" cy="8" r="5" fill="${l.color}"/>
        <text x="20" y="12" class="sans" font-size="13.5" font-weight="600" fill="#E2E8F0">${esc(l.name)}</text>
        <text x="235" y="12" class="mono" font-size="12.5" font-weight="700" fill="${l.color}" text-anchor="end">${l.pct}%</text>
      </g>`;
    })
    .join("\n      ");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="260" viewBox="0 0 1200 260" fill="none">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1200" y2="260" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#060A18"/>
      <stop offset="100%" stop-color="#0B0E24"/>
    </linearGradient>
    <linearGradient id="line" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#00F5FF"/>
      <stop offset="50%" stop-color="#A855F7"/>
      <stop offset="100%" stop-color="#10B981" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <style>
    .mono { font-family: 'JetBrains Mono', 'Fira Code', Consolas, monospace; }
    .sans { font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif; }
  </style>

  <rect x="2" y="2" width="1196" height="256" rx="20" fill="url(#bg)" stroke="#1E293B" stroke-width="1.5"/>

  <text x="30" y="38" class="mono" font-size="13" font-weight="700" fill="#00F5FF" letter-spacing="1.8">05 // LIVE GITHUB TELEMETRY</text>
  <text x="1170" y="38" class="mono" font-size="11" fill="#64748B" text-anchor="end">AUTO-SYNCED: ${esc(data.syncedAt)}</text>
  <rect x="30" y="48" width="1140" height="1.5" fill="url(#line)" opacity="0.55"/>

  <!-- Left 2x2 Live KPI Grid -->
  <g transform="translate(30, 68)">
    <rect x="0" y="0" width="275" height="78" rx="14" fill="#0A142B" stroke="#00F5FF" stroke-opacity="0.4"/>
    <text x="20" y="28" class="mono" font-size="11" font-weight="700" fill="#67E8F9" letter-spacing="1">CONTRIBUTIONS (1Y)</text>
    <text x="20" y="62" class="sans" font-size="30" font-weight="800" fill="#FFFFFF">${esc(data.contributions)}</text>

    <rect x="291" y="0" width="275" height="78" rx="14" fill="#130C2B" stroke="#A855F7" stroke-opacity="0.45"/>
    <text x="311" y="28" class="mono" font-size="11" font-weight="700" fill="#D8B4FE" letter-spacing="1">PUBLIC REPOSITORIES</text>
    <text x="311" y="62" class="sans" font-size="30" font-weight="800" fill="#FFFFFF">${esc(data.publicRepos)}</text>

    <rect x="0" y="92" width="275" height="78" rx="14" fill="#071D1E" stroke="#10B981" stroke-opacity="0.4"/>
    <text x="20" y="120" class="mono" font-size="11" font-weight="700" fill="#6EE7B7" letter-spacing="1">STARS EARNED</text>
    <text x="20" y="154" class="sans" font-size="30" font-weight="800" fill="#FFFFFF">${esc(data.totalStars)}</text>

    <rect x="291" y="92" width="275" height="78" rx="14" fill="#1D0B1B" stroke="#F43F5E" stroke-opacity="0.4"/>
    <text x="311" y="120" class="mono" font-size="11" font-weight="700" fill="#FDA4AF" letter-spacing="1">GITHUB FOLLOWERS</text>
    <text x="311" y="154" class="sans" font-size="30" font-weight="800" fill="#FFFFFF">${esc(data.followers)}</text>
  </g>

  <!-- Right Panel: Language DNA Spectrum -->
  <g transform="translate(624, 68)">
    <rect x="0" y="0" width="546" height="170" rx="14" fill="#0A1024" stroke="#334155" stroke-opacity="0.7"/>
    <text x="20" y="28" class="mono" font-size="11.5" font-weight="700" fill="#C084FC" letter-spacing="1.2">LANGUAGE DNA SPECTRUM</text>

    <g transform="translate(20, 44)">
      ${barSegments}
    </g>

    <g transform="translate(20, 74)">
      ${legendRows}
    </g>
  </g>
</svg>
`;
}

function renderActivitySVG(data) {
  const rows = data.activities
    .slice(0, 5)
    .map((ev, i) => {
      const y = 78 + i * 32;
      return `<g>
    <rect x="28" y="${y - 14}" width="54" height="20" rx="5" fill="${ev.bg}" stroke="${ev.color}" stroke-opacity="0.6"/>
    <text x="55" y="${y}" class="mono" font-size="10.5" font-weight="700" fill="${ev.color}" text-anchor="middle">${esc(ev.tag)}</text>
    <text x="96" y="${y}" class="mono" font-size="13" font-weight="700" fill="#00F5FF">${esc(truncate(ev.repo, 24))}</text>
    <text x="320" y="${y}" class="sans" font-size="13" fill="#CBD5E1">${esc(truncate(ev.detail, 72))}</text>
    <text x="1170" y="${y}" class="mono" font-size="11.5" fill="#64748B" text-anchor="end">${esc(ev.date)}</text>
  </g>`;
    })
    .join("\n  ");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="236" viewBox="0 0 1200 236" fill="none">
  <defs>
    <linearGradient id="actBg" x1="0" y1="0" x2="1200" y2="236" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#060A16"/>
      <stop offset="100%" stop-color="#0B0F23"/>
    </linearGradient>
  </defs>
  <style>
    .mono { font-family: 'JetBrains Mono', 'Fira Code', Consolas, monospace; }
    .sans { font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif; }
  </style>

  <rect x="2" y="2" width="1196" height="232" rx="18" fill="url(#actBg)" stroke="#1E293B" stroke-width="1.5"/>
  <rect x="2" y="2" width="1196" height="40" rx="18" fill="#0E152B"/>
  <rect x="2" y="24" width="1196" height="18" fill="#0E152B"/>
  <line x1="2" y1="42" x2="1198" y2="42" stroke="#1E293B" stroke-width="1"/>

  <circle cx="26" cy="22" r="5.5" fill="#F43F5E"/>
  <circle cx="46" cy="22" r="5.5" fill="#F59E0B"/>
  <circle cx="66" cy="22" r="5.5" fill="#10B981"/>
  <text x="92" y="26" class="mono" font-size="12" fill="#94A3B8">askahmad@github:~$ tail -n 5 ship-log.stream</text>
  <text x="1172" y="26" class="mono" font-size="11" fill="#34D399" text-anchor="end">● LIVE FEED</text>

  ${rows}
</svg>
`;
}

async function main() {
  let data;
  try {
    data = await fetchGitHubData();
  } catch (err) {
    console.warn("GitHub API fetch failed, using seeded fallback:", err.message);
    data = {
      contributions: 657,
      publicRepos: 31,
      totalStars: 0,
      followers: 0,
      topLangs: [
        { name: "JavaScript", pct: 46, color: "#FACC15" },
        { name: "TypeScript", pct: 26, color: "#38BDF8" },
        { name: "Dart", pct: 18, color: "#00F5FF" },
        { name: "CSS", pct: 6, color: "#EC4899" },
        { name: "HTML", pct: 4, color: "#F97316" },
      ],
      activities: [
        { tag: "SHIP", color: "#00F5FF", bg: "#082F49", repo: "askahmad", detail: "Launched custom Neon Modern GitHub profile HUD", date: formatDate(new Date().toISOString()) },
        { tag: "PUSH", color: "#C084FC", bg: "#2E1065", repo: "SKILVEX-Studio", detail: "Updated AI agent skills router & playbooks", date: formatDate(new Date().toISOString()) },
        { tag: "PUSH", color: "#34D399", bg: "#064E3B", repo: "inzaish-collection-", detail: "Refined luxury e-commerce storefront UI", date: formatDate(new Date().toISOString()) },
        { tag: "PUSH", color: "#FBBF24", bg: "#451A03", repo: "Habit-Tracker", detail: "Enhanced RPG habit streaks & focus timer", date: formatDate(new Date().toISOString()) },
        { tag: "PUSH", color: "#FB7185", bg: "#4C0519", repo: "Learnozi_app", detail: "Improved AI flashcards & study planner flow", date: formatDate(new Date().toISOString()) },
      ],
      syncedAt: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC",
    };
  }

  const assetsDir = path.resolve(process.cwd(), "assets");
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.writeFileSync(path.join(assetsDir, "live-telemetry.svg"), renderTelemetrySVG(data), "utf8");
  fs.writeFileSync(path.join(assetsDir, "live-activity.svg"), renderActivitySVG(data), "utf8");
  console.log("Updated assets/live-telemetry.svg and assets/live-activity.svg successfully.");
}

main();
