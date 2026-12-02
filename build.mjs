import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const data = JSON.parse(readFileSync(root + 'content/workshop.json', 'utf8'));
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Copy blocks keep editorial text separate from the fixed page layout.
const readCopy = path => {
  const blocks = new Map();
  let key = null;
  let lines = [];
  const finish = () => {
    if (key === null) return;
    const value = lines.join('\n').trim();
    if (!value) throw new Error(`Empty text block "${key}" in ${path}`);
    blocks.set(key, value.replace(/\s*\n\s*/g, ' '));
  };
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const heading = /^## ([a-z0-9]+(?:-[a-z0-9]+)*)\s*$/.exec(line);
    if (heading) {
      finish();
      key = heading[1];
      if (blocks.has(key)) throw new Error(`Duplicate text block "${key}" in ${path}`);
      lines = [];
    } else if (key !== null) {
      if (/^##/.test(line)) throw new Error(`Invalid text block heading in ${path}: ${line}`);
      lines.push(line);
    } else if (line.trim() && !/^# /.test(line)) {
      throw new Error(`Unexpected text before the first block in ${path}`);
    }
  }
  finish();
  return blocks;
};
const copy = readCopy(root + 'content/page.md');
const raw = key => {
  if (!copy.has(key)) throw new Error(`Missing text block "${key}" in content/page.md`);
  return copy.get(key);
};
const text = key => escape(raw(key));
// Check every expected block, including text used only once details are confirmed.
const requiredCopy = [
  "document-title", "document-description", "skip-link", "brand-name", "brand-year",
  "menu-label", "menu-close-label", "programme-heading", "venue-navigation", "registration-heading", "contact-navigation",
  "hero-title", "hero-subtitle", "hero-dates", "hero-location", "hero-region", "hero-photo-description",
  "poster-call-heading", "poster-call-introduction", "poster-call-link", "poster-submission-description",
  "poster-deadline-label", "poster-deadline", "poster-decisions-label", "poster-decisions",
  "poster-form-link", "poster-venue-note", "poster-venue-link", "poster-contact",
  "about-heading", "about-introduction", "about-paragraph-one", "about-paragraph-two",
  "programme-note", "abstracts-link", "abstracts-pending", "venue-heading", "venue-introduction",
  "venue-photo-description", "getting-there", "hiking-emphasis", "hiking-paragraph", "accommodation",
  "monday-routes", "weather-note", "registration-fee-pending", "registration-pending",
  "committee-heading", "committee-pending", "contact-introduction", "contact-pending", "footer-identity",
  "back-to-top", "supporter-introduction", "photography-introduction", "photography-by", "photography-note",
  "label-registration-fee", "label-hiking-distance", "label-hiking-elevation", "label-hiking-time",
  "label-hiking-difficulty", "label-hiking-footwear", "label-hiking-equipment",
];
for (const key of requiredCopy) raw(key);
for (const key of copy.keys()) {
  if (!requiredCopy.includes(key)) throw new Error(`Unknown text block "${key}" in content/page.md`);
}
// A repository Pages site can use BASE_PATH=/repository-name; a user or
// organisation Pages site uses an empty BASE_PATH. No hosting is activated here.
const inputBasePath = process.env.BASE_PATH || '';
if (inputBasePath && (!/^\/?[A-Za-z0-9._/-]+\/?$/.test(inputBasePath) || inputBasePath.split('/').some(part => part === '.' || part === '..'))) {
  throw new Error('BASE_PATH must be a site path such as /alpine-bnp-2027');
}
const basePath = inputBasePath.replace(/^\/+|\/+$/g, '');
const withBasePath = html => html.replace(/\b(href|src)="\/(?!\/)([^"]*)"/g, (_, attribute, path) => `${attribute}="/${basePath ? basePath + '/' : ''}${path}"`);

const link = value => {
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) ? escape(url.href) : null; }
  catch { return null; }
};
// Editorial paragraphs may contain Markdown links; labels and attributes remain plain text.
const linkedText = key => {
  const value = raw(key);
  let rendered = '';
  let cursor = 0;
  for (const match of value.matchAll(/\[([^\]\n]+)\]\(([^)\n]+)\)/g)) {
    const destination = link(match[2]);
    if (!destination) throw new Error(`Invalid web link in text block "${key}"`);
    rendered += escape(value.slice(cursor, match.index));
    rendered += `<a href="${destination}">${escape(match[1])}</a>`;
    cursor = match.index + match[0].length;
  }
  return rendered + escape(value.slice(cursor));
};
const hikingFields = [[raw('label-hiking-distance'), 'distance'], [raw('label-hiking-elevation'), 'elevationGain'], [raw('label-hiking-time'), 'hikingTime'], [raw('label-hiking-difficulty'), 'difficulty'], [raw('label-hiking-footwear'), 'footwear'], [raw('label-hiking-equipment'), 'equipment']];
const confirmedFields = (fields, values) => fields.filter(([, key]) => values[key]).map(([label, key]) => `<div><dt>${escape(label)}</dt><dd>${escape(values[key])}</dd></div>`).join('');
const hikingDetails = confirmedFields(hikingFields, data.hiking);
const posterSubmissionUrl = link(data.posterSubmissionUrl);
if (data.posterSubmissionUrl && !posterSubmissionUrl) throw new Error('Invalid poster submission link in content/workshop.json');
const organisers = data.organisers.filter(o => o.name);
const supporters = data.supporters.filter(s => s.confirmed);
const email = data.contactEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.contactEmail) ? data.contactEmail : null;

function eventRow(event) {
  return `<li><span class="period">${escape(event.period)}</span><div><span class="event-title">${escape(event.title)}</span></div></li>`;
}

const submissionPath = '/submission/';

function renderPage({ title, description, body, submission = false }) {
  const homeAnchor = submission ? '/' : '';
  return `<!doctype html>
<html lang="en-GB">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <meta name="description" content="${description}">
  <meta name="theme-color" content="#244d43">
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Crect width='40' height='40' rx='5' fill='%23244d43'/%3E%3Cpath d='M5 31 17 9l8 15 4-7 7 14H5Z' fill='none' stroke='white' stroke-width='2'/%3E%3C/svg%3E">
  <link rel="stylesheet" href="/assets/site.css">
  <script src="/assets/site.js" defer></script>
</head>
<body>
  <a class="skip-link" href="#main">${text('skip-link')}</a>
  <header class="site-header">
    <div class="wrap header-inner">
      <a class="brand" href="${homeAnchor}#top">${text('brand-name')} <span>${text('brand-year')}</span></a>
      <button class="menu-button" type="button" aria-expanded="false" aria-controls="navigation" data-close-label="${text('menu-close-label')}">${text('menu-label')}</button>
      <nav id="navigation" aria-label="Main navigation">
        ${posterSubmissionUrl ? `<a href="${submission ? submissionPath : '#posters'}"${submission ? ' aria-current="page"' : ''}>${text('poster-call-heading')}</a>` : ''}
        <a href="${homeAnchor}#programme">${text('programme-heading')}</a>
        <a href="${homeAnchor}#venue">${text('venue-navigation')}</a>
        <a href="${homeAnchor}#registration">${text('registration-heading')}</a>
        <a href="${homeAnchor}#contact">${text('contact-navigation')}</a>
      </nav>
    </div>
  </header>
  ${body}
  <footer class="wrap site-footer">
    <div class="footer-top"><span>${text('footer-identity')}</span><a href="#top">${text('back-to-top')}</a></div>
    ${supporters.length ? `<p class="supporters">${text('supporter-introduction')} ${supporters.map(s => s.logo ? `<img src="${escape(s.logo)}" alt="${escape(s.label)}" loading="lazy">` : escape(s.label)).join(' · ')}</p>` : ''}
    ${submission ? '' : `<p class="photo-credits">${text('photography-introduction')} ${data.photographs.map(p => `<a href="${link(p.source)}" target="_blank" rel="noopener noreferrer">${escape(p.title)}</a> ${text('photography-by')} ${escape(p.author)} · <a href="${link(p.licenceUrl)}" target="_blank" rel="noopener noreferrer">${escape(p.licence)}</a>`).join('; ')}. ${text('photography-note')}</p>`}
  </footer>
</body>
</html>`;
}

const home = `
  <main id="main">
    <div class="wrap hero" id="top">
      <div class="hero-heading">
        <div>
          <h1>${text('hero-title')}</h1>
          <p class="subtitle">${text('hero-subtitle')}</p>
        </div>
        <p class="event-meta"><strong>${text('hero-dates')}</strong><br>${text('hero-location')}<br>${text('hero-region')}</p>
      </div>
      <img class="hero-photo" src="/assets/hero.jpg" width="1920" height="1080" alt="${text('hero-photo-description')}" fetchpriority="high">
    </div>

    <div class="wrap page-content">
      ${posterSubmissionUrl ? `<section class="section poster-call" id="posters" aria-labelledby="posters-title">
        <h2 id="posters-title">${text('poster-call-heading')}</h2>
        <div class="section-content prose">
          <p>${text('poster-call-introduction')}</p>
          <p><strong>${text('poster-deadline-label')}</strong> · ${text('poster-deadline')}</p>
          <p><a class="button" href="${submissionPath}">${text('poster-call-link')}</a></p>
        </div>
      </section>` : ''}
      <section class="section intro" id="about" aria-labelledby="about-title">
        <h2 id="about-title">${text('about-heading')}</h2>
        <div class="section-content prose">
          <p class="lead">${text('about-introduction')}</p>
          <p>${linkedText('about-paragraph-one')}</p>
          <p>${text('about-paragraph-two')}</p>
        </div>
      </section>

      <section class="section" id="programme" aria-labelledby="programme-title">
        <h2 id="programme-title">${text('programme-heading')}</h2>
        <div class="section-content">
          <p class="section-note">${text('programme-note')}</p>
          <div class="schedule">${data.days.map(d => `
            <div class="schedule-day">
              <p class="day-date"><strong>${escape(d.name)}</strong><span>${escape(d.date.replace(' 2027', ''))}</span></p>
              <ul class="event-list">${d.events.map(eventRow).join('')}</ul>
            </div>`).join('')}
          </div>
          ${link(data.abstractsUrl) ? `<p class="after-schedule"><a href="${link(data.abstractsUrl)}">${text('abstracts-link')}</a></p>` : `<p class="section-note after-schedule">${text('abstracts-pending')}</p>`}
        </div>
      </section>

      <section class="section" id="venue" aria-labelledby="venue-title">
        <h2 id="venue-title">${text('venue-heading')}</h2>
        <div class="section-content prose">
          <p class="lead">${text('venue-introduction')}</p>
          <img class="venue-photo" src="/assets/rifugio.jpg" width="1400" height="960" alt="${text('venue-photo-description')}" loading="lazy">
          <p>${text('getting-there')}</p>
          <p><strong>${text('hiking-emphasis')}</strong> ${text('hiking-paragraph')}</p>
          ${hikingDetails ? `<dl class="confirmed-details">${hikingDetails}</dl>` : ''}
          <p>${text('accommodation')}</p>
          <p>${text('monday-routes')}</p>
          <p class="section-note">${text('weather-note')}</p>
        </div>
      </section>

      <section class="section" id="registration" aria-labelledby="registration-title">
        <h2 id="registration-title">${text('registration-heading')}</h2>
        <div class="section-content prose">
          <p>${text('label-registration-fee')}: ${data.registration.fee ? escape(data.registration.fee) : text('registration-fee-pending')}</p>
          <p class="registration-status">${text('registration-pending')}</p>
        </div>
      </section>

      <section class="section" id="contact" aria-labelledby="contact-title">
        <h2 id="contact-title">${text('committee-heading')}</h2>
        <div class="section-content prose">
          ${organisers.length ? `<ul class="organisers">${organisers.map(o => `<li>${o.photo ? `<img src="${escape(o.photo)}" width="64" height="64" loading="lazy" alt="${escape(o.name)}">` : ''}<div><strong>${link(o.webpage) ? `<a href="${link(o.webpage)}">${escape(o.name)}</a>` : escape(o.name)}</strong>${o.role ? `<span>${escape(o.role)}</span>` : ''}${o.institution ? `<span>${escape(o.institution)}</span>` : ''}</div></li>`).join('')}</ul>` : `<p>${text('committee-pending')}</p>`}
          ${email ? `<p>${text('contact-introduction')} <a href="mailto:${escape(email)}">${escape(email)}</a>.</p>` : `<p>${text('contact-pending')}</p>`}
        </div>
      </section>
    </div>
  </main>`;

const submission = `
  <main class="wrap" id="main">
    <article class="submission-page" id="top">
      <p class="event-meta">${text('hero-dates')} · ${text('hero-location')}</p>
      <h1>${text('poster-call-heading')}</h1>
      <p class="lead">${text('poster-call-introduction')}</p>
      <dl class="submission-dates">
        <div>
          <dt>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="3" y="5" width="18" height="16" rx="2"/>
              <path d="M7 3v4m10-4v4M3 10h18m-6 5h2"/>
            </svg>
            ${text('poster-deadline-label')}
          </dt>
          <dd>${text('poster-deadline')}</dd>
        </div>
        <div>
          <dt>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 3a5.5 5.5 0 0 0-5.5 5.5v3c0 2.4-1.1 3.7-2.5 5.5h16c-1.4-1.8-2.5-3.1-2.5-5.5v-3A5.5 5.5 0 0 0 12 3Zm-2 17a2.3 2.3 0 0 0 4 0"/>
            </svg>
            ${text('poster-decisions-label')}
          </dt>
          <dd>${text('poster-decisions')}</dd>
        </div>
      </dl>
      <div class="prose submission-instructions">
        <p><a class="button" href="${posterSubmissionUrl}">${text('poster-form-link')}</a></p>
        <p>${text('poster-venue-note')} <a href="/#venue">${text('poster-venue-link')}</a>.</p>
        ${email ? `<p>${text('poster-contact')} <a href="mailto:${escape(email)}">${escape(email)}</a></p>` : ''}
      </div>
    </article>
  </main>`;

rmSync(root + 'dist', { recursive: true, force: true });
mkdirSync(root + 'dist', { recursive: true });
cpSync(root + 'assets', root + 'dist/assets', { recursive: true });
writeFileSync(root + 'dist/index.html', withBasePath(renderPage({
  title: text('document-title'),
  description: text('document-description'),
  body: home,
})));
if (posterSubmissionUrl) {
  const submissionDirectory = root + 'dist' + submissionPath;
  mkdirSync(submissionDirectory, { recursive: true });
  writeFileSync(submissionDirectory + 'index.html', withBasePath(renderPage({
    title: `${text('poster-call-heading')} · ${text('hero-title')}`,
    description: text('poster-submission-description'),
    body: submission,
    submission: true,
  })));
}
console.log('Built the Alpine BNP 2027 website.');
