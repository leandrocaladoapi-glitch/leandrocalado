import { containmentCopy, containmentHref, containmentImage } from "./src/aiCrimeExplainers";
import { whistleblowingCopy, whistleblowingHref, whistleblowingImage, whistleblowingPath } from "./src/agentWhistleblowingExplainer";
import { museSentinelCopy, museSentinelHref, museSentinelImage, museSentinelPath } from "./src/metaMuseSentinelExplainer";
import { harnessChecklistCopy, harnessChecklistHref, harnessChecklistImage, harnessChecklistPath } from "./src/harnessSecurityChecklist";
import * as fs from "fs";
import * as path from "path";
import { booksData } from "./src/data";
import { articlesData } from "./src/articlesData";
import { AI_CRIME_BASE_PATH, AI_CRIME_BOOK_URL, AICrimeLanguage, aiCrimeCases, getLocalizedAICrimePath } from "./src/aiCrimeData";
import { aiCrimeUi, localizeAICrimeCase, localizeAICrimeCases } from "./src/aiCrimeI18n";

const escapeHtml = (value: string) => value
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/\"/g, "&quot;");

const crimeLanguages: AICrimeLanguage[] = ["en", "pt", "es", "fr", "it", "ja"];

const localizedPagePath = (pagePath: string, language: AICrimeLanguage) => {
  if (pagePath.startsWith(AI_CRIME_BASE_PATH)) return getLocalizedAICrimePath(pagePath, language);
  return language === "en" ? pagePath : `/${language}${pagePath}`;
};

const crimeAlternates = (path: string) => [
  ...crimeLanguages.map((language) => ({ language, href: `https://leandrocaladoferreira.com${localizedPagePath(path, language)}` })),
  { language: "x-default", href: `https://leandrocaladoferreira.com${localizedPagePath(path, "en")}` },
];

const renderCrimeBookCTA = (language: AICrimeLanguage) => {
  const t = aiCrimeUi[language];
  return `
  <aside class="border border-red-500/25 bg-[#111] p-8 mt-12">
    <p class="font-mono text-[9px] font-bold uppercase tracking-widest text-red-400">${escapeHtml(t.bookEyebrow)}</p>
    <h2 class="font-serif text-3xl font-light italic text-white mt-2">Nobody Told It to Lie</h2>
    <p class="text-sm leading-relaxed text-gray-400 mt-3 max-w-2xl">${escapeHtml(t.bookDescription)}</p>
    <a href="${AI_CRIME_BOOK_URL}" target="_blank" rel="noopener noreferrer sponsored" data-mcp-action="buy-ai-crime-files-book" data-mcp-description="Open the official Amazon page for Nobody Told It to Lie by Leandro Calado" class="inline-block bg-red-600 px-5 py-3 mt-5 font-mono text-[10px] font-bold uppercase tracking-widest text-white">${escapeHtml(t.readAmazon)}</a>
    <a href="/books/nobody-told-it-to-lie" class="inline-block text-red-400 underline px-5 py-3">Nobody Told It to Lie — ${language === "pt" ? "sobre o livro" : "book details"}</a>
  </aside>
`;
};

const renderContainmentLink = (language: AICrimeLanguage, showImage = false) => {
  const copy = containmentCopy[language];
  return `<aside class="border border-red-500/25 p-6 mt-12 bg-[#101010]">
    ${showImage ? `<img src="${containmentImage}" width="1600" height="900" loading="lazy" alt="${escapeHtml(copy.alt)}" class="aspect-video w-full max-w-lg object-cover mb-6" />` : ''}
    <p class="text-xs text-red-400">${escapeHtml(copy.label)}</p>
    <h2 class="font-serif text-3xl text-white mt-3"><a href="${containmentHref(language)}">${escapeHtml(copy.title)}</a></h2>
    <p class="text-sm text-gray-400 mt-3">${escapeHtml(copy.description)}</p>
    <a href="${containmentHref(language)}" class="inline-block text-red-400 mt-5">${escapeHtml(copy.read)} &rarr;</a>
  </aside>`;
};

const renderWhistleblowingLink = (language: AICrimeLanguage, showImage = false) => {
  const copy = whistleblowingCopy[language];
  return `<aside class="border border-red-500/25 p-6 mt-12 bg-[#101010]">
    ${showImage ? `<img src="${whistleblowingImage}" width="1600" height="900" loading="lazy" alt="${escapeHtml(copy.alt)}" class="aspect-video w-full max-w-lg object-cover mb-6" />` : ''}
    <p class="text-xs text-red-400">${escapeHtml(copy.label)}</p>
    <h2 class="font-serif text-3xl text-white mt-3"><a href="${whistleblowingHref(language)}">${escapeHtml(copy.title)}</a></h2>
    <p class="text-sm text-gray-400 mt-3">${escapeHtml(copy.description)}</p>
    <a href="${whistleblowingHref(language)}" class="inline-block text-red-400 mt-5">${escapeHtml(copy.read)} &rarr;</a>
  </aside>`;
};

const renderMuseSentinelLink = (language: AICrimeLanguage, showImage = false) => {
  const copy = museSentinelCopy[language];
  return `<aside class="border border-amber-500/25 p-6 mt-12 bg-[#101010]">
    ${showImage ? `<img src="${museSentinelImage}" width="1600" height="900" loading="lazy" alt="${escapeHtml(copy.alt)}" class="aspect-video w-full max-w-lg object-cover mb-6" />` : ''}
    <p class="text-xs text-amber-400">${escapeHtml(copy.label)}</p>
    <h2 class="font-serif text-3xl text-white mt-3"><a href="${museSentinelHref(language)}">${escapeHtml(copy.title)}</a></h2>
    <p class="text-sm text-gray-400 mt-3">${escapeHtml(copy.description)}</p>
    <a href="${museSentinelHref(language)}" class="inline-block text-amber-400 mt-5">${escapeHtml(copy.read)} &rarr;</a>
  </aside>`;
};

const renderHarnessChecklistLink = (language: AICrimeLanguage, showImage = false) => {
  const copy = harnessChecklistCopy[language];
  return `<aside class="border border-[#F27D26]/30 p-6 mt-12 bg-[#101010]">
    ${showImage ? `<img src="${harnessChecklistImage}" width="1600" height="900" loading="lazy" alt="${escapeHtml(copy.alt)}" class="aspect-video w-full object-cover mb-6" />` : ''}
    <p class="text-xs text-[#F27D26]">${escapeHtml(copy.eyebrow)}</p>
    <h2 class="font-serif text-3xl text-white mt-3"><a href="${harnessChecklistHref(language)}">${escapeHtml(copy.title)}</a></h2>
    <p class="text-sm text-gray-400 mt-3">${escapeHtml(copy.description)}</p>
    <a href="${harnessChecklistHref(language)}" class="inline-block text-[#F27D26] mt-5">Open the checklist &rarr;</a>
  </aside>`;
};

const crimeIndexRoutes = crimeLanguages.map((language) => {
  const t = aiCrimeUi[language];
  const cases = localizeAICrimeCases(aiCrimeCases, language);
  const routePath = getLocalizedAICrimePath(AI_CRIME_BASE_PATH, language);
  return {
    path: routePath,
    title: `${t.archiveName} | ${language === "en" ? "Documented Autonomous AI Crime" : t.heroEyebrow}`,
    description: t.heroDescription,
    canonical: `https://leandrocaladoferreira.com${routePath}`,
    schemaType: `AICrimeIndex:${language}`,
    language,
    alternates: crimeAlternates(AI_CRIME_BASE_PATH),
    htmlContent: `
    <section class="bg-[#090909] text-white px-6 py-24">
      <div class="max-w-6xl mx-auto">
        <span class="font-mono text-[10px] font-bold uppercase tracking-widest text-red-400">${escapeHtml(t.heroEyebrow)}</span>
        <h1 class="font-serif text-6xl font-light italic leading-tight mt-5">${escapeHtml(t.archiveName)}</h1>
        <p class="text-lg leading-relaxed text-gray-400 mt-6 max-w-2xl">${escapeHtml(t.heroDescription)}</p>
        ${renderCrimeBookCTA(language)}
        <div class="grid md:grid-cols-2 xl:grid-cols-4 gap-6 mt-14">
          ${cases.map((item) => `
            <article class="border border-white/10 bg-[#101010] p-6">
              <span class="font-mono text-[9px] font-bold uppercase tracking-widest text-red-400">${escapeHtml(t.caseLabel)} ${item.caseNumber}</span>
              <h2 class="font-serif text-2xl font-light italic leading-tight text-white mt-4">${escapeHtml(item.shortTitle)}</h2>
              <p class="text-xs leading-relaxed text-gray-400 mt-3">${escapeHtml(item.excerpt)}</p>
              <a href="${getLocalizedAICrimePath(`${AI_CRIME_BASE_PATH}/${item.slug}`, language)}" class="inline-block font-mono text-[9px] font-bold uppercase tracking-widest text-red-400 mt-6">${escapeHtml(t.openFile)} &rarr;</a>
            </article>
          `).join("")}
        </div>
        <section class="grid lg:grid-cols-2 gap-6">${renderHarnessChecklistLink(language, true)}${renderMuseSentinelLink(language, true)}${renderWhistleblowingLink(language, true)}${renderContainmentLink(language, true)}</section>
        <section class="border-y border-white/10 py-12 mt-16">
          <h2 class="font-serif text-3xl font-light italic text-white">${escapeHtml(t.archiveCriteria)}</h2>
          <ol class="grid md:grid-cols-2 gap-4 mt-6">${t.criteria.map((criterion) => `<li class="border border-white/10 p-4 text-sm text-gray-400">${escapeHtml(criterion)}</li>`).join("")}</ol>
        </section>
        <section class="mt-16"><h2 class="font-serif text-3xl font-light italic text-white">${escapeHtml(t.faqTitle)}</h2>${t.faq.map((item) => `<div class="mt-6"><h3 class="text-lg text-white">${escapeHtml(item.question)}</h3><p class="text-sm leading-relaxed text-gray-400 mt-2">${escapeHtml(item.answer)}</p></div>`).join("")}</section>
        ${renderCrimeBookCTA(language)}
      </div>
    </section>
  `,
  };
});

const crimeArticleRoutes = crimeLanguages.flatMap((language) => aiCrimeCases.map((baseItem) => {
  const item = localizeAICrimeCase(baseItem, language);
  const t = aiCrimeUi[language];
  const basePath = `${AI_CRIME_BASE_PATH}/${item.slug}`;
  const routePath = getLocalizedAICrimePath(basePath, language);
  const archivePath = getLocalizedAICrimePath(AI_CRIME_BASE_PATH, language);
  return {
  path: routePath,
  title: `${item.title} | Leandro Calado`,
  description: item.excerpt,
  canonical: `https://leandrocaladoferreira.com${routePath}`,
  schemaType: `AICrime:${language}:${item.slug}`,
  ogType: "article",
  image: item.featuredImage ? {
    url: `https://leandrocaladoferreira.com${item.featuredImage.url}`,
    width: item.featuredImage.width,
    height: item.featuredImage.height,
    type: item.featuredImage.type,
    alt: item.title,
  } : undefined,
  language,
  alternates: crimeAlternates(basePath),
  htmlContent: `
    <article class="bg-[#090909] text-white px-6 py-20">
      <div class="max-w-4xl mx-auto">
        <a href="${archivePath}" class="font-mono text-[9px] font-bold uppercase tracking-widest text-gray-500">&larr; ${escapeHtml(t.allFiles)}</a>
        <div class="mt-10"><span class="bg-red-600 px-3 py-2 font-mono text-[9px] font-bold uppercase tracking-widest">${escapeHtml(t.caseLabel)} ${item.caseNumber}</span></div>
        <p class="font-mono text-xs uppercase tracking-widest text-gray-500 mt-7">${escapeHtml(item.kicker)}</p>
        <h1 class="font-serif text-5xl font-light italic leading-tight mt-4">${escapeHtml(item.title)}</h1>
        <p class="mt-4 text-sm text-gray-400">${escapeHtml(t.by)} <a href="/" rel="author" class="underline">Leandro Calado Ferreira</a> · ${escapeHtml(t.published)} ${escapeHtml(item.published)}</p>
        <p class="text-lg leading-relaxed text-gray-400 mt-6">${escapeHtml(item.excerpt)}</p>
        ${item.caseNumber === "001" ? renderCrimeBookCTA(language) : ""}
        ${item.featuredImage ? `<figure class="mt-10 overflow-hidden border border-white/10 bg-[#101010]"><img src="${item.featuredImage.url}" alt="${escapeHtml(item.title)}" width="${item.featuredImage.width}" height="${item.featuredImage.height}" fetchpriority="high" class="aspect-video w-full object-cover" /></figure>` : ""}
        <dl class="grid sm:grid-cols-3 border border-white/10 mt-10">
          <div class="p-5 border-r border-white/10"><dt class="font-mono text-[8px] uppercase text-gray-600">${escapeHtml(t.criminalConduct)}</dt><dd class="text-xs text-gray-300 mt-2">${escapeHtml(item.criminalConduct)}</dd></div>
          <div class="p-5 border-r border-white/10"><dt class="font-mono text-[8px] uppercase text-gray-600">${escapeHtml(t.autonomy)}</dt><dd class="text-xs text-gray-300 mt-2">${escapeHtml(item.autonomy)}</dd></div>
          <div class="p-5"><dt class="font-mono text-[8px] uppercase text-gray-600">${escapeHtml(t.legalStatus)}</dt><dd class="text-xs text-gray-300 mt-2">${escapeHtml(item.legalStatus)}</dd></div>
        </dl>
        <div class="mt-14">
          ${item.sections.map((section, index) => `
            <section class="mb-12">
              <span class="font-mono text-[9px] font-bold text-red-500">0${index + 1}</span>
              <h2 class="font-serif text-3xl font-light italic text-white mt-2">${escapeHtml(section.heading)}</h2>
              <div class="space-y-5 text-[15px] leading-7 text-gray-300 mt-5">
                ${section.paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("")}
                ${section.bullets ? `<ul class="border-l border-red-500/40 pl-5 space-y-3 text-sm text-gray-400">${section.bullets.map((bullet) => `<li>${escapeHtml(bullet)}</li>`).join("")}</ul>` : ""}
              </div>
            </section>
          `).join("")}
        </div>
        <section class="border-t border-white/10 pt-10">
          <h2 class="font-serif text-3xl font-light italic text-white">${escapeHtml(t.evidenceDesk)}</h2>
          <div class="space-y-3 mt-6">
            ${item.sources.map((source) => `<a href="${source.url}" target="_blank" rel="noopener noreferrer" class="block border border-white/10 p-4 text-sm text-gray-300">${escapeHtml(source.label)} <span class="text-red-400">• ${escapeHtml(source.publisher)} • ${source.kind} source</span></a>`).join("")}
          </div>
        </section>
        <section class="grid lg:grid-cols-2 gap-6">${renderHarnessChecklistLink(language)}${renderMuseSentinelLink(language)}${renderContainmentLink(language)}${renderWhistleblowingLink(language)}</section>
        ${renderCrimeBookCTA(language)}
      </div>
    </article>
  `,
  };
}));

const whistleblowingRoutes = crimeLanguages.map((language) => {
  const copy = whistleblowingCopy[language];
  const routePath = whistleblowingHref(language);
  const archivePath = getLocalizedAICrimePath(AI_CRIME_BASE_PATH, language);
  const languageLinks = crimeLanguages.map((lang) => `<a href="${whistleblowingHref(lang)}" hreflang="${lang}" lang="${lang}" class="border border-white/10 px-3 py-2 text-xs text-gray-300">${lang.toUpperCase()}</a>`).join('');
  return {
    path: routePath,
    title: copy.title,
    description: copy.description,
    canonical: `https://leandrocaladoferreira.com${routePath}`,
    schemaType: `HarnessExplainer:${language}`,
    ogType: 'article',
    image: { url: `https://leandrocaladoferreira.com${whistleblowingImage}`, width: 1600, height: 900, type: 'image/webp', alt: copy.alt },
    language,
    alternates: crimeAlternates(whistleblowingPath),
    htmlContent: `<article class="bg-[#090909] text-white px-6 py-20"><div class="max-w-4xl mx-auto">
      <a href="${archivePath}" class="font-mono text-xs uppercase text-gray-500">&larr; The AI Crime Files</a>
      <p class="font-mono text-xs uppercase text-red-400 mt-10">${escapeHtml(copy.label)}</p>
      <h1 class="font-serif text-5xl font-light italic leading-tight mt-4">${escapeHtml(copy.title)}</h1>
      <p class="text-lg leading-relaxed text-gray-300 mt-6">${escapeHtml(copy.directAnswer)}</p>
      <figure class="mt-10"><img src="${whistleblowingImage}" alt="${escapeHtml(copy.alt)}" width="1600" height="900" fetchpriority="high" class="aspect-video w-full object-cover" /><figcaption class="text-xs text-gray-500 mt-2">Original editorial illustration. The research described below was a controlled experiment.</figcaption></figure>
      <p class="border-l-4 border-amber-500 bg-amber-500/5 p-5 text-sm text-amber-100 mt-8"><strong>Evidence classification:</strong> ${escapeHtml(copy.classification)}</p>
      <nav aria-label="Languages" class="flex flex-wrap gap-2 mt-8">${languageLinks}</nav>
      <div class="mt-14">${copy.sections.map((section, index) => `<section class="mb-12"><span class="font-mono text-xs text-red-500">0${index + 1}</span><h2 class="font-serif text-3xl text-white mt-2">${escapeHtml(section.heading)}</h2><div class="space-y-5 text-[15px] leading-7 text-gray-300 mt-5">${section.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}${section.bullets ? `<ul class="border-l border-red-500/40 pl-6 space-y-3">${section.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>` : ''}</div></section>`).join('')}</div>
      <section class="border-t border-white/10 pt-10"><h2 class="font-serif text-3xl text-white">Sources</h2><div class="space-y-3 mt-6"><a href="https://arxiv.org/html/2609.04170v1" target="_blank" rel="noopener noreferrer" class="block border border-white/10 p-4 text-gray-300">Primary paper · Google DeepMind researchers · September 3, 2026</a><a href="https://indianexpress.com/article/technology/artificial-intelligence/ai-agents-google-deepmind-paper-key-findings-10868387/" target="_blank" rel="noopener noreferrer" class="block border border-white/10 p-4 text-gray-300">Independent coverage · The Indian Express · September 8, 2026</a></div></section>
      <section class="mt-12"><h2 class="font-serif text-3xl text-white">FAQ</h2>${copy.faq.map((item) => `<details class="border border-white/10 p-5 mt-4"><summary class="cursor-pointer text-lg">${escapeHtml(item.question)}</summary><p class="text-gray-300 mt-3">${escapeHtml(item.answer)}</p></details>`).join('')}</section>
      <aside class="grid md:grid-cols-3 gap-5 mt-12"><a href="${harnessChecklistHref(language)}" class="border border-[#F27D26]/30 p-6"><strong class="text-[#F27D26]">Security checklist</strong><span class="block text-white mt-2">10 Harness Engineering checks before production</span></a><a href="${containmentHref(language)}" class="border border-red-500/25 p-6"><strong class="text-red-400">Related analysis</strong><span class="block text-white mt-2">${escapeHtml(containmentCopy[language].title)}</span></a><a href="/books/harness-engineering-ai-coding-agents" class="border border-red-500/25 p-6"><strong class="text-red-400">Harness Engineering</strong><span class="block text-white mt-2">Production controls for AI coding agents</span></a></aside>
      ${renderCrimeBookCTA(language)}
    </div></article>`,
  };
});

const museSentinelRoutes = crimeLanguages.map((language) => {
  const copy = museSentinelCopy[language];
  const routePath = museSentinelHref(language);
  const archivePath = getLocalizedAICrimePath(AI_CRIME_BASE_PATH, language);
  const languageLinks = crimeLanguages.map((lang) => `<a href="${museSentinelHref(lang)}" hreflang="${lang}" lang="${lang}" class="border border-white/10 px-3 py-2 text-xs text-gray-300">${lang.toUpperCase()}</a>`).join('');
  return {
    path: routePath, title: copy.title, description: copy.description,
    canonical: `https://leandrocaladoferreira.com${routePath}`,
    schemaType: `MuseSentinel:${language}`, ogType: 'article', language,
    image: { url: `https://leandrocaladoferreira.com${museSentinelImage}`, width: 1600, height: 900, type: 'image/webp', alt: copy.alt },
    alternates: crimeAlternates(museSentinelPath),
    htmlContent: `<article class="bg-[#090909] text-white px-6 py-20"><div class="max-w-4xl mx-auto">
      <a href="${archivePath}" class="font-mono text-xs uppercase text-gray-500">&larr; The AI Crime Files</a>
      <p class="font-mono text-xs uppercase text-amber-400 mt-10">${escapeHtml(copy.label)}</p>
      <h1 class="font-serif text-5xl font-light italic leading-tight mt-4">${escapeHtml(copy.title)}</h1>
      <p class="text-lg leading-relaxed text-gray-300 mt-6">${escapeHtml(copy.directAnswer)}</p>
      <figure class="mt-10"><img src="${museSentinelImage}" alt="${escapeHtml(copy.alt)}" width="1600" height="900" fetchpriority="high" class="aspect-video w-full object-cover" /><figcaption class="text-xs text-gray-500 mt-2">Original editorial illustration · September 9, 2026</figcaption></figure>
      <p class="border-l-4 border-amber-500 bg-amber-500/5 p-5 text-sm text-amber-100 mt-8"><strong>Evidence classification:</strong> ${escapeHtml(copy.classification)}</p>
      <nav aria-label="Languages" class="flex flex-wrap gap-2 mt-8">${languageLinks}</nav>
      <div class="mt-14">${copy.sections.map((section, index) => `<section class="mb-12"><span class="font-mono text-xs text-amber-500">0${index + 1}</span><h2 class="font-serif text-3xl text-white mt-2">${escapeHtml(section.heading)}</h2><div class="space-y-5 text-[15px] leading-7 text-gray-300 mt-5">${section.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}${section.bullets ? `<ul class="border-l border-amber-500/40 pl-6 space-y-3">${section.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>` : ''}</div></section>`).join('')}</div>
      <section class="border-t border-white/10 pt-10"><h2 class="font-serif text-3xl text-white">Sources</h2><div class="space-y-3 mt-6"><a href="https://research.meta.ai/blog/security-and-safety-for-ai-agents-our-approach-with-muse" target="_blank" rel="noopener noreferrer" class="block border border-white/10 p-4 text-gray-300">Primary architecture report · Meta AI Research · September 8, 2026</a><a href="https://www.reuters.com/business/meta-launches-ai-agent-that-can-access-other-apps-send-emails-make-payments-2026-09-08/" target="_blank" rel="noopener noreferrer" class="block border border-white/10 p-4 text-gray-300">Independent reporting · Reuters · September 8, 2026</a><a href="https://www.wired.com/story/meta-releases-muse-a-personal-ai-agent-with-privacy-built-into-it/" target="_blank" rel="noopener noreferrer" class="block border border-white/10 p-4 text-gray-300">Independent technical coverage · WIRED · September 8, 2026</a><a href="https://apnews.com/article/meta-muse-ai-agent-3a4572eb4cf4e95d8a0dfdad6e6ca065" target="_blank" rel="noopener noreferrer" class="block border border-white/10 p-4 text-gray-300">Independent launch coverage · Associated Press · September 8, 2026</a></div></section>
      <section class="mt-12"><h2 class="font-serif text-3xl text-white">FAQ</h2>${copy.faq.map((item) => `<details class="border border-white/10 p-5 mt-4"><summary class="cursor-pointer text-lg">${escapeHtml(item.question)}</summary><p class="text-gray-300 mt-3">${escapeHtml(item.answer)}</p></details>`).join('')}</section>
      <aside class="grid md:grid-cols-3 gap-5 mt-12"><a href="${harnessChecklistHref(language)}" class="border border-[#F27D26]/30 p-6"><strong class="text-[#F27D26]">Security checklist</strong><span class="block text-white mt-2">10 Harness Engineering checks before production</span></a><a href="${containmentHref(language)}" class="border border-red-500/25 p-6"><strong class="text-red-400">Related analysis</strong><span class="block text-white mt-2">${escapeHtml(containmentCopy[language].title)}</span></a><a href="/books/harness-engineering-ai-coding-agents" class="border border-amber-500/25 p-6"><strong class="text-amber-400">Harness Engineering book</strong><span class="block text-white mt-2">Permissions, sandboxes, approval gates and production controls</span></a></aside>
      ${renderCrimeBookCTA(language)}
    </div></article>`,
  };
});

const harnessChecklistRoutes = crimeLanguages.map((language) => {
  const copy = harnessChecklistCopy[language];
  const routePath = harnessChecklistHref(language);
  const languageLinks = crimeLanguages.map((lang) => `<a href="${harnessChecklistHref(lang)}" hreflang="${lang}" lang="${lang}" class="border border-white/10 px-3 py-2 text-xs text-gray-300">${lang.toUpperCase()}</a>`).join('');
  return {
    path: routePath, title: copy.title, description: copy.description,
    canonical: `https://leandrocaladoferreira.com${routePath}`,
    schemaType: `HarnessChecklist:${language}`, ogType: 'article', language,
    image: { url: `https://leandrocaladoferreira.com${harnessChecklistImage}`, width: 1600, height: 900, type: 'image/webp', alt: copy.alt },
    alternates: crimeAlternates(harnessChecklistPath),
    htmlContent: `<article class="bg-[#090909] text-white px-6 py-20"><div class="max-w-5xl mx-auto">
      <a href="/books/harness-engineering-ai-coding-agents" class="font-mono text-xs uppercase text-gray-500">Harness Engineering book &larr;</a>
      <p class="font-mono text-xs uppercase text-[#F27D26] mt-10">${escapeHtml(copy.eyebrow)}</p>
      <h1 class="font-serif text-5xl font-light italic leading-tight mt-4">${escapeHtml(copy.title)}</h1>
      <p class="text-lg leading-relaxed text-gray-300 mt-6">${escapeHtml(copy.intro)}</p>
      <p class="border border-[#F27D26]/40 bg-[#101010] p-5 text-gray-200 mt-6"><strong class="text-[#F27D26]">Check items 1 and 2 automatically:</strong> paste your <code>.mcp.json</code> or Claude Code <code>settings.json</code> into the free <a href="https://huggingface.co/spaces/lcaladoferreira/mcp-config-security-scan" target="_blank" rel="noopener" class="text-[#F27D26] underline">MCP Config Security Scan</a> to find unpinned MCP servers and permissions that allow arbitrary execution. It runs in your browser.</p>
      <figure class="mt-10"><img src="${harnessChecklistImage}" alt="${escapeHtml(copy.alt)}" width="1600" height="900" fetchpriority="high" class="aspect-video w-full object-cover" /><figcaption class="text-xs text-gray-500 mt-2">Original editorial illustration · September 10, 2026</figcaption></figure>
      <p class="border-l-4 border-amber-500 bg-amber-500/5 p-5 text-sm text-amber-100 mt-8"><strong>Evidence classification:</strong> ${escapeHtml(copy.classification)}</p>
      <nav aria-label="Languages" class="flex flex-wrap gap-2 mt-8">${languageLinks}</nav>
      <section class="mt-14 border border-white/10 bg-[#101010] p-7"><h2 class="font-serif text-3xl">What the study measured</h2><p class="text-gray-300 leading-7 mt-4">${escapeHtml(copy.findings)}</p><div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-7"><div class="border border-white/10 p-4"><strong class="text-2xl text-[#F27D26]">3,171</strong><span class="block text-xs text-gray-500 mt-1">repositories</span></div><div class="border border-white/10 p-4"><strong class="text-2xl text-[#F27D26]">16.0%</strong><span class="block text-xs text-gray-500 mt-1">security defect</span></div><div class="border border-white/10 p-4"><strong class="text-2xl text-[#F27D26]">9.8%</strong><span class="block text-xs text-gray-500 mt-1">unpinned MCP</span></div><div class="border border-white/10 p-4"><strong class="text-2xl text-[#F27D26]">3.8%</strong><span class="block text-xs text-gray-500 mt-1">skill pre-approved shell</span></div></div></section>
      <section class="mt-14"><h2 class="font-serif text-4xl">The 10 production checks</h2><ol class="mt-8 space-y-5">${copy.checks.map((check, i) => `<li class="border border-white/10 p-6"><div class="flex gap-5"><strong class="font-mono text-[#F27D26]">${String(i + 1).padStart(2, '0')}</strong><div><h3 class="text-xl text-white">${escapeHtml(check.title)}</h3><p class="text-gray-300 mt-3 leading-7"><strong>Test:</strong> ${escapeHtml(check.test)}</p><p class="text-sm text-gray-500 mt-2"><strong>Evidence:</strong> ${escapeHtml(check.evidence)}</p></div></div></li>`).join('')}</ol><p class="text-gray-300 mt-8 leading-7">Two of these checks in practice: <a href="/harness-engineering/archived-mcp-servers-ai-coding-agents" class="text-[#F27D26] underline">coding agents that still install archived MCP servers</a> (check 1) and <a href="/ai-agent-reliability/stop-duplicate-agent-actions-after-timeout" class="text-[#F27D26] underline">stopping an agent from repeating a write after a timeout</a> (check 9). To grade your own setup, <a href="https://huggingface.co/spaces/lcaladoferreira/ai-agent-security-scorecard" target="_blank" rel="noopener" class="text-[#F27D26] underline">run the free AI Agent Security Scorecard on Hugging Face</a>. For the MCP side of a production harness, the free pocketbook <em>MCP in Production 2026</em> explains <a href="/books/mcp-in-production-2026" class="text-[#F27D26] underline">OAuth 2.1 scopes and one identity per agent</a>.</p></section>
      <section class="mt-14"><h2 class="font-serif text-3xl">Threat path: from installation to side effect</h2><div class="grid md:grid-cols-5 gap-3 mt-6 text-center text-sm"><div class="border border-white/10 p-4">Marketplace artifact</div><div class="border border-white/10 p-4">Harness configuration</div><div class="border border-white/10 p-4">Agent context</div><div class="border border-white/10 p-4">Tool authority</div><div class="border border-red-500/30 p-4 text-red-300">External side effect</div></div><p class="text-gray-400 mt-5 leading-7">A secure harness places independent checks between every step. Reviewing the model alone cannot detect a package that changes later, a skill that carries shell permission, or an approval that authorizes more than the user saw.</p></section>
      <section class="mt-14 border-t border-white/10 pt-10"><h2 class="font-serif text-3xl">Primary evidence and reproducibility</h2><div class="space-y-3 mt-6"><a href="https://arxiv.org/html/2609.07360" target="_blank" rel="noopener noreferrer" class="block border border-white/10 p-4 text-gray-300">Primary paper · Scanning the Harness · September 7, 2026</a><a href="https://github.com/redhat-community-ai-tools/harness-eval" target="_blank" rel="noopener noreferrer" class="block border border-white/10 p-4 text-gray-300">Released scanner · harness-eval</a><a href="https://github.com/Benkapner/harness-eval-experiments" target="_blank" rel="noopener noreferrer" class="block border border-white/10 p-4 text-gray-300">Study artifact · corpus, verdicts and regeneration scripts</a></div></section>
      <section class="mt-14"><h2 class="font-serif text-3xl">FAQ</h2>${copy.faq.map((item) => `<details class="border border-white/10 p-5 mt-4"><summary class="cursor-pointer text-lg">${escapeHtml(item.question)}</summary><p class="text-gray-300 mt-3">${escapeHtml(item.answer)}</p></details>`).join('')}</section>
      <aside class="mt-14 border border-[#F27D26]/30 bg-[#101010] p-8"><p class="font-mono text-xs uppercase text-[#F27D26]">From checklist to production system</p><h2 class="font-serif text-3xl mt-3">Harness Engineering for AI Coding Agents</h2><p class="text-gray-300 mt-4 max-w-2xl">Use the free checklist now. For the complete system—task contracts, permission boundaries, validators, CI gates, memory control and recovery—continue with Leandro Calado's practical book.</p><a href="/books/harness-engineering-ai-coding-agents" data-mcp-action="open-harness-engineering-book" class="inline-block bg-[#F27D26] px-5 py-3 mt-6 text-xs font-bold uppercase">See the Harness Engineering book</a></aside>
    </div></article>`
  };
});

// Absolute routes to pre-render
const routes = [
  {
    path: "/",
    title: "Leandro Calado Ferreira: Data Engineering, AI and AI Agents",
    description: "Data engineer and technical author. Articles, free labs and pocketbooks on data engineering, LLMs on data and autonomous AI agents, with code you can run.",
    canonical: "https://leandrocaladoferreira.com/",
    schemaType: "Home",
    htmlContent: `
<section class="border-y border-[#F27D26]/30 bg-[#111] py-8 px-6"><div class="max-w-7xl mx-auto"><p class="text-[#F27D26] text-xs uppercase tracking-widest">New free Python incident lab</p><h2 class="text-2xl text-white mt-2">AI Agent Reliability Engineering</h2><p class="text-gray-400 mt-2">Reproduce duplicate actions after a timeout. Test contracts, restart recovery and concurrent delivery.</p><a href="/books/ai-agent-reliability-engineering" class="inline-block mt-4 text-[#F27D26] underline">Run the free lab and read the opening chapters →</a><p class="text-gray-400 mt-3">Before an agent reaches production, run the <a href="/harness-engineering/ai-agent-security-checklist" class="underline hover:text-[#F27D26]">10 security checks for AI agents</a>, then read how <a href="/ai-agents" class="underline hover:text-[#F27D26]">MCP, orchestration and governance work in production</a>.</p><p class="text-gray-400 mt-5 text-sm uppercase tracking-widest">New this week</p><ul class="mt-2 space-y-2 text-gray-300"><li><a href="/trend-radar" class="underline hover:text-[#F27D26]"><strong>New, free, updated daily: Trend Radar</strong>, the 28-day attention forecast for 180+ AI tools, gadgets, viral products, games and coins (TimesFM + Wikipedia data, with its own track record)</a></li><li><a href="/trend-radar/sector/data-and-ai-engineering" class="underline hover:text-[#F27D26]">Data engineering and AI trends: is DuckDB, MCP or Apache Iceberg gaining or losing attention? 28-day forecast, rebuilt daily</a></li><li><a href="/data-engineering/text-to-sql-leaderboards-vs-your-warehouse" class="underline hover:text-[#F27D26]">Text-to-SQL is solved on leaderboards and unsolved in your warehouse: 30 business questions, clean vs realistic warehouse, and a SQL guardrail that allowed all 28 wrong answers</a></li><li><a href="/data-engineering/mcp-database-injection-kit" class="underline hover:text-[#F27D26]">Wrapping your database in MCP brought SQL injection back: scan your MCP server and fire 5 payloads at it (free kit)</a></li><li><a href="/harness-engineering/mcp-vs-cli-agent-database-access" class="underline hover:text-[#F27D26]">MCP vs CLI for agent database access: the same 5 destructive queries through both, and what actually stopped them</a></li><li><a href="/harness-engineering/claude-md-is-not-a-guardrail" class="underline hover:text-[#F27D26]">Your CLAUDE.md is not a guardrail: audit which rules are only text, plus a hook tested on 22 tool calls</a></li><li><a href="/bounties/sql-write-gate" class="underline hover:text-[#F27D26]">New bounty board: build a SQL write gate for AI data agents that passes 29 tests (a regex gate passes 19)</a></li><li><a href="/harness-engineering/freehand-agent-harness-data-agents-gate" class="underline hover:text-[#F27D26]">Microsoft's Freehand paper says the best agent harness decides the least. Keep the write gate anyway (runnable test)</a></li><li><a href="https://huggingface.co/spaces/lcaladoferreira/agent-write-access-policy" target="_blank" rel="noopener" class="underline hover:text-[#F27D26]">The agent didn't go rogue, the token did: run the same agent SQL with and without a write-access policy (free, in the browser)</a></li><li><a href="/data-engineering/agent-least-privilege-kit" class="underline hover:text-[#F27D26]">If your agent logs in as you, your audit log is fiction: free least-privilege GRANT kit for data agents</a></li><li><a href="/data-engineering/pipeline-replay-test-kit" class="underline hover:text-[#F27D26]">Your AI-written pipeline passes once. Replay it: free replay test kit for SQL load steps</a></li><li><a href="/ai-agent-reliability/stop-duplicate-agent-actions-after-timeout" class="underline">How to stop an AI agent from repeating an action after a timeout</a></li><li><a href="/harness-engineering/archived-mcp-servers-ai-coding-agents" class="underline">Why AI coding agents still install archived MCP servers</a></li><li><a href="https://huggingface.co/spaces/lcaladoferreira/ai-agent-security-scorecard" target="_blank" rel="noopener" class="underline">Score your agent harness on 10 security controls (free, in the browser)</a></li></ul><p class="text-gray-400 mt-5 text-sm uppercase tracking-widest">Free pocketbooks, read online</p><ul class="mt-2 space-y-2 text-gray-300"><li><a href="/books/mcp-in-production-2026" class="underline hover:text-[#F27D26]">MCP in Production 2026: stateless servers, tasks and OAuth scopes</a></li><li><a href="/books/from-demo-to-production" class="underline hover:text-[#F27D26]">From Demo to Production: evals, observability and rollback for agents</a></li><li><a href="/books/agentic-data-engineering-practice" class="underline hover:text-[#F27D26]">Agentic Data Engineering: agents that build and fix pipelines</a></li></ul><p class="text-gray-400 mt-5 text-sm uppercase tracking-widest">RAG is dead? MCP is dead?</p><ul class="mt-2 space-y-2 text-gray-300"><li><a href="/books/practical-llm-engineering-python" class="underline hover:text-[#F27D26]">Build both once before you believe either: Practical LLM Engineering with Python, with a short grounding test for your RAG demo</a></li></ul><p class="text-gray-400 mt-5 text-sm uppercase tracking-widest">Data agents on Databricks</p><ul class="mt-2 space-y-2 text-gray-300"><li><a href="/books/harness-engineering-data-agents-databricks" class="underline hover:text-[#F27D26]">Can your Databricks data agent be trusted near production? Take the 4-question test</a></li><li><a href="/data-engineering/duckdb-vs-pyspark-ai-data-agent" class="underline hover:text-[#F27D26]">DuckDB vs PySpark for a data agent: I timed both on the same 20 tool calls</a></li></ul></div></section>
      <!-- Hero Section -->
      <section class="min-h-[85vh] flex flex-col justify-center py-20 px-6">
        <div class="max-w-7xl mx-auto w-full">
          <span class="text-[#F27D26] font-bold text-xs uppercase tracking-widest block mb-4">Data Engineer • Technical Author • AI Agents on Data</span>
          <h1 class="text-4xl sm:text-6xl md:text-7xl font-light italic mb-6 leading-tight font-serif text-white">
            Data engineering for teams putting<br>
            <span class="text-[#F27D26]">AI agents</span> on <span class="text-gray-400">real data</span>
          </h1>
          <p class="text-gray-400 text-lg max-w-2xl mb-12 leading-relaxed">
            Leandro Calado is a data engineer and technical author. He tests what autonomous AI agents do with real data (SQL, pipelines, database access through MCP) and publishes the test, the data and the fix.
          </p>
          <div class="flex flex-wrap gap-4">
            <a href="/start-here" class="px-6 py-4 border border-[#F5F5F0] text-[#F5F5F0] hover:bg-white hover:text-black font-semibold uppercase tracking-widest text-xs transition-colors rounded-sm">Start here</a>
            <a href="/books" class="px-6 py-4 border border-rose-500/20 text-[#F27D26] hover:border-[#F27D26]/40 font-semibold uppercase tracking-widest text-xs transition-colors rounded-sm">Browse books</a>
          </div>
          <a href="/data-engineering/text-to-sql-leaderboards-vs-your-warehouse" class="block mt-7 max-w-2xl border-l-2 border-amber-500 pl-4 py-1">
            <span class="block font-mono text-[9px] font-bold uppercase tracking-widest text-amber-400">New test · Dec 15, 2026</span>
            <strong class="block mt-1 text-sm text-white">Is text-to-SQL production ready? Schema-literal SQL matched the governed metric on 30 of 30 questions in a clean warehouse and 2 of 30 in a realistic one &rarr;</strong>
          </a>
        </div>
      </section>
<section class="border-y border-[#F27D26]/30 bg-[#111] py-8 px-6"><div class="max-w-7xl mx-auto"><p class="text-[#F27D26] text-xs uppercase tracking-widest">Skills pack for Claude, US$ 9</p><h2 class="text-2xl text-white mt-2">166 Claude skills for finding buyers, setting a price and selling online</h2><p class="text-gray-400 mt-2">Each skill is a text file that gives your agent one job: check if an idea has buyers, do the math on a price, write the opening lines of a video. Eight playbooks tell you which one to run first. You download one ZIP and pay by card, PayPal or USDC. The skills give you the steps; they do not guarantee sales.</p><p class="mt-4 space-x-6"><a href="https://leandrocaladoferreira.com/income-skills?src=home-pack#pack" class="inline-block bg-[#F27D26] text-black font-bold px-5 py-3 rounded">Get the 166 skills for US$ 9</a><a href="https://leandrocaladoferreira.com/income-skills?src=home-pack" class="inline-block text-[#F27D26] underline">See how I test them, one by one →</a></p></div></section>
<section class="border-y border-[#F27D26]/30 bg-[#111] py-8 px-6"><div class="max-w-7xl mx-auto"><p class="text-[#F27D26] text-xs uppercase tracking-widest">New book — available now</p><h2 class="text-2xl text-white mt-2">Contain the Agent: AI Agent Security, Sandboxing, Egress Control, Monitoring, and Liability</h2><p class="text-gray-400 mt-2">Read Chapter 1 free (with the Python lab and the one-page containment checklist), then get the full book on Amazon for US$ 9.99.</p><p class="mt-4 space-x-6"><a href="https://leandrocaladoferreira.com/agent-guardrail-kit?src=home" class="inline-block text-[#F27D26] underline">Free Agent Guardrail Kit →</a><a href="https://leandrocaladoferreira.com/books/contain-the-agent-sample?src=home" class="inline-block text-[#F27D26] underline">Read the free sample →</a><a href="https://leandrocaladoferreira.com/go/B0HVZ3VBTN?src=home" class="inline-block text-[#F27D26] underline">Get the full book on Amazon — US$ 9.99 →</a><a href="https://leandrocaladoferreira.com/oracle.html?src=home" class="inline-block text-[#F27D26] underline">Free Data Agent Oracle →</a><a href="https://leandrocaladoferreira.com/go/bundle?src=home" class="inline-block text-[#F27D26] underline">Production Data Agents — Field Bundle (checklists + config pack) — US$ 49 →</a></p><p class="text-gray-400 mt-5 text-sm uppercase tracking-widest">Para engenheiros de dados no Brasil</p><ul class="mt-2 space-y-2 text-gray-300"><li><a href="https://leandrocaladoferreira.com/vagas?src=home" class="underline hover:text-[#F27D26]">Vagas da gringa em dólar pra engenheiro de dados (curadoria semanal)</a></li><li><a href="https://leandrocaladoferreira.com/podcast-vagas-gringa?src=home" class="underline hover:text-[#F27D26]">Podcast Vagas da Gringa (toda semana)</a></li><li><a href="https://leandrocaladoferreira.com/aulas-etl-com-agentes?src=home" class="underline hover:text-[#F27D26]">Guia grátis + cursos gravados: ETL com agentes de IA</a></li></ul></div></section>
<section class="border-y border-[#F27D26]/30 bg-[#111] py-8 px-6"><div class="max-w-7xl mx-auto"><p class="text-[#F27D26] text-xs uppercase tracking-widest">Where to follow</p><h2 class="text-2xl text-white mt-2">Published everywhere engineers read</h2><ul class="mt-4 grid gap-2 text-gray-300 sm:grid-cols-2 lg:grid-cols-3"><li><a href="https://www.amazon.com/author/leandrocalado" target="_blank" rel="noopener" class="underline hover:text-[#F27D26]"><strong>Amazon author page</strong> — 116+ technical books</a></li><li><a href="https://www.linkedin.com/in/lcaladoferreira/" target="_blank" rel="noopener" class="underline hover:text-[#F27D26]"><strong>LinkedIn</strong> — USD remote jobs every Monday + hot takes</a></li><li><a href="https://dev.to/leandrocaladoapiglitch" target="_blank" rel="noopener" class="underline hover:text-[#F27D26]"><strong>Dev.to</strong> — articles on agents and data</a></li><li><a href="https://huggingface.co/lcaladoferreira" target="_blank" rel="noopener" class="underline hover:text-[#F27D26]"><strong>Hugging Face</strong> — datasets and Spaces on trending papers</a></li><li><a href="https://www.youtube.com/@LeandroCaladoF" target="_blank" rel="noopener" class="underline hover:text-[#F27D26]"><strong>YouTube</strong> — daily Shorts</a></li><li><a href="https://www.instagram.com/leandrocaladof" target="_blank" rel="noopener" class="underline hover:text-[#F27D26]"><strong>Instagram</strong> — reels and carousels</a></li><li><a href="https://www.tiktok.com/@euvivantagem0" target="_blank" rel="noopener" class="underline hover:text-[#F27D26]"><strong>TikTok</strong> — daily cuts</a></li><li><a href="https://bsky.app/profile/lcalado.bsky.social" target="_blank" rel="noopener" class="underline hover:text-[#F27D26]"><strong>Bluesky</strong> — hot takes</a></li><li><a href="https://x.com/leandrocaladof" target="_blank" rel="noopener" class="underline hover:text-[#F27D26]"><strong>X</strong> — threads</a></li><li><a href="https://leandrocaladof.substack.com" target="_blank" rel="noopener" class="underline hover:text-[#F27D26]"><strong>Substack</strong> — newsletter</a></li><li><a href="https://leandrocaladof.hashnode.dev" target="_blank" rel="noopener" class="underline hover:text-[#F27D26]"><strong>Hashnode</strong> — articles</a></li><li><a href="https://hackernoon.com/u/leandrocaladof" target="_blank" rel="noopener" class="underline hover:text-[#F27D26]"><strong>HackerNoon</strong> — strongest article of the week</a></li><li><a href="https://news.ycombinator.com/user?id=leandrocaladof" target="_blank" rel="noopener" class="underline hover:text-[#F27D26]"><strong>Hacker News</strong> — discussions</a></li><li><a href="https://www.producthunt.com/@leandrocaladof" target="_blank" rel="noopener" class="underline hover:text-[#F27D26]"><strong>Product Hunt</strong> — launches</a></li><li><a href="https://www.indiehackers.com/leandrocaladof" target="_blank" rel="noopener" class="underline hover:text-[#F27D26]"><strong>Indie Hackers</strong> — building in public</a></li><li><a href="https://pt.quora.com/profile/Leandro-Calado-Ferreira" target="_blank" rel="noopener" class="underline hover:text-[#F27D26]"><strong>Quora</strong> — answers (PT)</a></li><li><a href="https://br.pinterest.com/leandrocaladof/" target="_blank" rel="noopener" class="underline hover:text-[#F27D26]"><strong>Pinterest</strong> — pins</a></li><li><a href="https://leandrocaladoferreira.com/podcast-vagas-gringa?src=home" target="_blank" rel="noopener" class="underline hover:text-[#F27D26]"><strong>Podcast Vagas da Gringa</strong> — weekly, in Portuguese</a></li></ul></div></section>
    `
  },
  {
    path: "/about",
    title: "Who Is Leandro Calado? Data Engineer and Author on AI Agents",
    description: "Leandro Calado is a data engineer and technical author who writes about data engineering, LLMs applied to data and autonomous AI agents, with free tools and tests you can run.",
    canonical: "https://leandrocaladoferreira.com/about",
    schemaType: "ProfilePage",
    htmlContent: `
      <section class="py-24 px-6 text-[#F5F5F0]">
        <div class="max-w-3xl mx-auto">
          <span class="text-[#F27D26] uppercase font-bold text-[10px] tracking-widest">About the author</span>
          <h1 class="text-4xl sm:text-5xl font-light italic mt-3 mb-8 font-serif">Who is Leandro Calado?</h1>
          <div class="space-y-6 text-gray-300 text-base leading-relaxed">
            <p>Leandro Calado (full name Leandro Calado Ferreira) is a data engineer and technical author based in São Paulo, Brazil. He writes about data engineering, LLMs applied to data and autonomous AI agents, and he publishes tests and free tools that show how agents behave on real data before they get near production.</p>
            <p>His work sits on three questions: what happens when agents write and run data pipelines or SQL, which controls (permissions, identity, MCP access, cost limits) keep them safe, and how agents fail on data, from duplicated actions after a timeout to prompt injection, with the test that reproduces each failure and the fix.</p>
          </div>

          <h2 class="text-2xl font-serif italic mt-14 mb-4">Free tools and datasets on Hugging Face</h2>
          <ul class="list-disc pl-5 space-y-2 text-gray-400 text-sm leading-relaxed">
            <li><a class="text-[#F27D26] underline" href="https://huggingface.co/spaces/lcaladoferreira/agent-retry-duplicate-actions">Agent Retry Duplicate-Action Simulator</a>: see how a retry after a timeout can run the same agent action twice.</li>
            <li><a class="text-[#F27D26] underline" href="https://huggingface.co/spaces/lcaladoferreira/ai-agent-security-scorecard">AI Agent Security Scorecard</a>: score an agent setup against 10 controls.</li>
            <li><a class="text-[#F27D26] underline" href="https://huggingface.co/spaces/lcaladoferreira/mcp-config-security-scan">MCP Config Security Scan</a>: find unpinned MCP servers and permissions that allow arbitrary execution.</li>
            <li><a class="text-[#F27D26] underline" href="https://huggingface.co/datasets/lcaladoferreira/ai-agent-security-tools">Open-Source AI Agent Security Tools</a> (dataset).</li>
          </ul>

          <h2 class="text-2xl font-serif italic mt-14 mb-4">Free labs, guides and pocketbooks</h2>
          <ul class="list-disc pl-5 space-y-2 text-gray-400 text-sm leading-relaxed">
            <li><a class="text-[#F27D26] underline" href="/books/agentic-data-engineering-practice">Agentic Data Engineering in Practice</a> (free pocketbook)</li>
            <li><a class="text-[#F27D26] underline" href="/books/mcp-in-production-2026">MCP in Production 2026</a> (free pocketbook)</li>
            <li><a class="text-[#F27D26] underline" href="/books/from-demo-to-production">From Demo to Production</a> (free pocketbook)</li>
            <li><a class="text-[#F27D26] underline" href="/books/ai-agent-reliability-engineering">AI Agent Reliability Engineering</a> (free lab)</li>
            <li><a class="text-[#F27D26] underline" href="/ai-agent-reliability/stop-duplicate-agent-actions-after-timeout">How to stop an AI agent from duplicating actions after a timeout</a></li>
            <li><a class="text-[#F27D26] underline" href="/harness-engineering/ai-agent-security-checklist">AI agent security checklist</a></li>
          </ul>

          <h2 class="text-2xl font-serif italic mt-14 mb-4">Books on data engineering, LLMs and AI agents</h2>
          <ul class="list-disc pl-5 space-y-2 text-gray-400 text-sm leading-relaxed">
            <li><a class="text-[#F27D26] underline" href="/books/harness-engineering-data-agents-databricks">Harness Engineering for Data Agents on Databricks</a>: agentic data platforms with MCP, data contracts and governance (<a class="underline" href="/go/B0HHZXPJV1?src=site" rel="noopener">Amazon</a>)</li>
            <li><a class="text-[#F27D26] underline" href="/books/harness-engineering-ai-coding-agents">Harness Engineering for AI Coding Agents</a>: guardrails, tests and CI gates for Claude Code, Codex and Python agents (<a class="underline" href="/go/B0GYG3WG4Q?src=site" rel="noopener">Amazon</a>)</li>
            <li><a class="text-[#F27D26] underline" href="/books/practical-llm-engineering-python">Practical LLM Engineering with Python</a>: AI agents, RAG pipelines and MCP servers (<a class="underline" href="/go/B0GZY8NM3L?src=site" rel="noopener">Amazon</a>)</li>
            <li>Mastering the Model Context Protocol (MCP): practical projects to connect LLMs with data and tools (<a class="underline" href="/go/B0F6569VCX?src=site" rel="noopener">Amazon</a>)</li>
          </ul>

          <h2 class="text-2xl font-serif italic mt-14 mb-4">Background</h2>
          <div class="space-y-4 text-gray-400 text-sm leading-relaxed">
            <p>He works as a data engineer on data pipelines, Databricks optimization and PySpark workloads, and founded LCF Consulting. He did postgraduate studies in data science at USP and in software development at IGTI.</p>
            <p>Profiles: <a class="text-[#F27D26] underline" href="https://huggingface.co/lcaladoferreira">Hugging Face</a>, <a class="text-[#F27D26] underline" href="https://github.com/lcaladoferreira">GitHub</a>, <a class="text-[#F27D26] underline" href="https://www.linkedin.com/in/lcaladoferreira/">LinkedIn</a>, <a class="text-[#F27D26] underline" href="https://www.amazon.com/author/leandrocalado">Amazon author page</a>. New articles: <a class="text-[#F27D26] underline" href="/feed.xml">RSS feed</a>.</p>
          </div>
          <div class="mt-12 text-left">
            <a href="/" class="text-[10px] uppercase font-bold font-mono tracking-widest text-[#F27D26] hover:underline">&larr; Back to home</a>
          </div>
        </div>
      </section>
    `
  },
  {
    path: "/start-here",
    title: "Start Here — Leandro Calado Ferreira",
    description: "Explore resources covering cloud data engineering, applied AI agents, automation and regulatory governance.",
    canonical: "https://leandrocaladoferreira.com/start-here",
    schemaType: "Start",
    htmlContent: `
      <section class="py-24 px-6 text-[#F5F5F0]">
        <div class="max-w-4xl mx-auto">
          <div class="text-center mb-16">
            <span class="text-[#F27D26] uppercase font-bold text-[10px] tracking-widest">Start Here</span>
            <h1 class="text-3xl sm:text-4xl font-light italic mt-3 mb-4 font-serif">Knowledge Ecosystem</h1>
            <p class="text-gray-400 text-sm max-w-2xl mx-auto leading-relaxed">Explore the technical subjects, original projects and research topics covered across this website.</p>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div class="p-8 bg-[#0F0F0F] border border-[#2A2A2A] rounded-sm hover:border-[#F27D26]/40 transition-colors">
              <h3 class="text-lg italic font-serif text-white mb-2">Applied AI in Production</h3>
              <p class="text-gray-400 text-xs mb-4">Multi-agent architecture using Model Context Protocol (MCP), with workflow automation and integrations built with n8n.</p>
              <a href="/ai-agents" class="text-[10px] uppercase font-bold font-mono tracking-widest text-[#F27D26] hover:underline">Explore topic &rarr;</a>
            </div>
            <div class="p-8 bg-[#0F0F0F] border border-[#2A2A2A] rounded-sm hover:border-[#F27D26]/40 transition-colors">
              <h3 class="text-lg italic font-serif text-white mb-2">Cloud Data Engineering</h3>
              <p class="text-gray-400 text-xs mb-4">Data pipelines using AWS Glue, PySpark and Athena, with governance practices across Databricks and Azure.</p>
              <a href="/data-engineering" class="text-[10px] uppercase font-bold font-mono tracking-widest text-[#F27D26] hover:underline">Explore topic &rarr;</a>
            </div>
          </div>
        </div>
      </section>
    `
  },
  {
    path: "/books",
    title: "International Technical Library — Leandro Calado Ferreira",
    description: "Explore technical books by Leandro Calado Ferreira on AI agents, data engineering, AWS, Databricks, automation and technology governance, with Amazon listing links.",
    canonical: "https://leandrocaladoferreira.com/books",
    schemaType: "Books",
    htmlContent: `
      <section class="py-24 px-6 text-[#F5F5F0]">
        <div class="max-w-7xl mx-auto">
          <div class="text-center mb-16">
            <span class="text-[#F27D26] uppercase font-bold text-[10px] tracking-widest">Amazon Kindle KDP</span>
            <h1 class="text-4xl font-light italic mt-3 mb-4 font-serif">International Technical Library</h1>
            <p class="text-gray-400 text-sm max-w-2xl mx-auto leading-relaxed">Practical guides on data engineering, AI agents, cloud platforms and automation, published in several languages.</p>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            ${booksData.map((book, idx) => `
              <div class="p-8 bg-[#0F0F0F] border border-[#2A2A2A] rounded-sm flex flex-col justify-between hover:border-[#F27D26]/40 transition-all">
                <div>
                  <div class="flex justify-between mb-4">
                    <span class="text-3xl">${book.coverEmoji}</span>
                    <span class="text-[10px] font-mono text-[#F27D26] uppercase border border-[#F27D26]/20 px-2 py-0.5 rounded-sm">${book.lang}</span>
                  </div>
                  <h3 class="text-lg italic font-serif text-white mb-2 leading-snug">${book.title}</h3>
                  <p class="text-xs text-gray-400 mb-6 leading-relaxed">${book.description}</p>
                </div>
                ${book.page ? `<a href="${book.page}" class="w-full text-center py-2.5 mb-2 text-[#F5F5F0] text-[10px] font-mono uppercase font-bold tracking-widest border border-[#2A2A2A] hover:border-[#F27D26]/40 rounded-sm block">Book page, free test inside</a>` : ""}
                <a href="${book.link}" target="_blank" rel="noopener noreferrer" class="w-full text-center py-2.5 bg-[#F27D26]/10 text-[#F27D26] text-[10px] font-mono uppercase font-bold tracking-widest border border-[#F27D26]/20 hover:bg-[#F27D26] hover:text-white transition-all rounded-sm block">View on Amazon</a>
              </div>
            `).join("")}
          </div>
        </div>
      </section>
    `
  },
  {
    path: "/articles",
    title: "Articles and Essays — Leandro Calado Ferreira",
    description: "Selected analyses and essays published by Leandro Calado Ferreira on Jusbrasil and Medium, at the intersection of technology, law and institutions.",
    canonical: "https://leandrocaladoferreira.com/articles",
    schemaType: "Articles",
    htmlContent: `
      <section class="py-24 px-6 text-[#F5F5F0]">
        <div class="max-w-7xl mx-auto">
          <div class="text-center mb-16">
            <span class="text-[#F27D26] uppercase font-bold text-[10px] tracking-widest">Published Articles</span>
            <h1 class="text-4xl font-light italic mt-3 mb-4 font-serif">Selected Articles and Essays</h1>
            <p class="text-gray-400 text-sm max-w-2xl mx-auto leading-relaxed">Essays combining digital law, data analysis and institutional questions around modern technology.</p>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
            ${articlesData.map((art, idx) => `
              <div class="p-8 bg-[#0F0F0F] border border-[#2A2A2A] rounded-sm flex flex-col justify-between hover:border-[#F27D26]/40 transition-all">
                <div>
                  <div class="flex justify-between items-center mb-4">
                    <span class="text-[10px] font-mono uppercase tracking-wider text-gray-500">${art.category}</span>
                    <span class="text-[9px] font-mono font-bold uppercase tracking-widest px-2.5 py-1 bg-white/5 border border-white/15 text-[#F27D26] rounded-sm">${art.platform}</span>
                  </div>
                  <h3 class="text-base italic font-serif text-white mb-3 hover:text-[#F27D26] transition-colors leading-snug">${art.title}</h3>
                  <p class="text-xs text-gray-400 mb-6 leading-relaxed">${art.excerpt}</p>
                </div>
                <div class="flex justify-between items-center">
                  <span class="text-[10px] font-mono text-gray-500">${art.views ? `👁️ ${art.views} views` : `👏 ${art.claps || 0} claps`}</span>
                  <a href="${art.link}" target="_blank" rel="noopener noreferrer" class="text-[10px] uppercase font-bold font-mono tracking-widest text-[#F27D26] hover:underline">Read article &rarr;</a>
                </div>
              </div>
            `).join("")}
          </div>
        </div>
      </section>
    `
  },
  {
    path: "/consulting",
    title: "Data & AI Consulting — Leandro Calado",
    description: "Data and AI consulting for companies, and building your company's data function with AI: data architecture, pipelines, LLMs and AI agents in production, with Leandro Calado.",
    canonical: "https://leandrocaladoferreira.com/consulting",
    schemaType: "Consulting",
    htmlContent: `
      <section class="py-24 px-6 text-[#F5F5F0]">
        <div class="max-w-3xl mx-auto">
          <div class="text-center mb-16">
            <span class="text-[#F27D26] uppercase font-bold text-[10px] tracking-widest">Consulting</span>
            <h1 class="text-4xl font-light italic mt-3 mb-4 font-serif">Data &amp; AI Consulting</h1>
            <p class="text-gray-400 text-sm max-w-xl mx-auto leading-relaxed">Direct consulting for companies with Leandro Calado: data architecture, AI and AI agents in production, and building your company's data function with AI.</p>
          </div>
          <div class="grid grid-cols-1 gap-8 mb-16">
            <div class="p-8 bg-[#0F0F0F] border border-[#2A2A2A] rounded-sm">
              <h2 class="text-xl italic font-serif text-[#F27D26] mb-3">What I work on</h2>
              <ul class="space-y-4 text-xs text-gray-300">
                <li class="flex items-start gap-2">
                  <span class="text-[#F27D26] font-bold">&bull;</span>
                  <span><strong>Data &amp; AI consulting:</strong> data architecture (lakehouse, Bronze/Silver/Gold layers, pipelines on Databricks, Microsoft Fabric, AWS and Azure), LLMs and AI agents running on company data, and the security and compliance of those systems.</span>
                </li>
                <li class="flex items-start gap-2">
                  <span class="text-[#F27D26] font-bold">&bull;</span>
                  <span><strong>Building your data function with AI:</strong> for companies with no data team yet, or a small one: designing the platform, the first sources, pipelines and metrics, with AI and agents doing part of the work from day one.</span>
                </li>
              </ul>
            </div>
          </div>
          <div class="text-center">
            <p class="text-sm text-gray-400 mb-6 font-mono">Discuss a Technical Project</p>
            <a href="mailto:leandrocalado.api@gmail.com" class="px-8 py-4 bg-[#F27D26] text-white text-[11px] uppercase font-mono tracking-widest font-bold rounded-sm border border-[#F27D26] hover:bg-transparent hover:text-[#F27D26] transition-colors">Request a Proposal</a>
          </div>
        </div>
      </section>
    `
  },
  {
    path: "/ai-agents",
    title: "AI Agents in Production: MCP, Orchestration and Governance",
    description: "Practical resources on Model Context Protocol (MCP), agent orchestration with n8n, prompt engineering and governance of autonomous AI systems.",
    canonical: "https://leandrocaladoferreira.com/ai-agents",
    schemaType: "SemanticHub",
    htmlContent: `
      <section class="py-24 px-6 text-[#F5F5F0]">
        <div class="max-w-3xl mx-auto">
          <span class="text-[#F27D26] uppercase font-bold text-[10px] tracking-widest">Production Systems Hub</span>
          <h1 class="text-4xl font-light italic mt-3 mb-6 font-serif">Applied AI in Production</h1>
          <div class="prose prose-invert text-gray-300 text-sm leading-relaxed space-y-6">
            <p>The <strong>Model Context Protocol (MCP)</strong> provides a standard interface for connecting language-model applications to tools and external data sources, helping separate model reasoning from the systems that execute operations.</p>
            <p>Context servers should run within controlled trust boundaries. Sandboxing, authorization and careful data handling help reduce exposure without eliminating security risk.</p>
            <h3 class="text-lg italic font-serif text-white mt-8 mb-3">Engineering Safer Multi-Agent Systems</h3>
            <p>Tools such as <strong>n8n</strong> can coordinate workflows and external APIs. Reliable multi-agent systems require authorization checks, explicit contracts, tests and careful handling of delegated actions.</p>
          </div>
          <div class="mt-12 text-left">
            <a href="/start-here" class="text-[10px] uppercase font-bold font-mono tracking-widest text-[#F27D26] hover:underline">&larr; Back to home</a>
          </div>
        </div>
      </section>
    `
  },
  {
    path: "/data-engineering",
    title: "Data Engineering with Spark, Databricks and AWS Glue",
    description: "Distributed data architecture and ETL/ELT pipelines using Apache Spark, Databricks, Delta Lake, AWS Glue and PySpark.",
    canonical: "https://leandrocaladoferreira.com/data-engineering",
    schemaType: "SemanticHub",
    htmlContent: `
      <section class="py-24 px-6 text-[#F5F5F0]">
        <div class="max-w-3xl mx-auto">
          <span class="text-[#F27D26] uppercase font-bold text-[10px] tracking-widest">Engineering Resources</span>
          <h1 class="text-4xl font-light italic mt-3 mb-6 font-serif">Cloud Data Engineering</h1>
          <div class="prose prose-invert text-gray-300 text-sm leading-relaxed space-y-6">
            <p>Large-scale data engineering uses parallel processing frameworks such as <strong>Apache Spark</strong> and managed data platforms such as <strong>Databricks</strong>.</p>
            <p>Enterprise pipelines can adopt a <strong>Lakehouse</strong> design, organizing data into Bronze, Silver and Gold layers on Amazon S3 or Azure Data Lake Storage, with Delta Lake for managed tables.</p>
            <h3 class="text-lg italic font-serif text-white mt-8 mb-3">Data Platform Optimization and FinOps</h3>
            <p>Engineering work for Itaú Unibanco included Glue and PySpark data workloads. Query design, execution planning and resource selection are key concerns when controlling data-platform costs.</p>
            <h3 class="text-lg italic font-serif text-white mt-8 mb-3">Data agents, tested on real data</h3>
            <ul class="list-disc pl-5 space-y-2">
              <li><a class="text-[#F27D26] underline" href="/data-engineering/duckdb-vs-pyspark-ai-data-agent">DuckDB vs PySpark for AI data agents</a>: the same 20 tool calls and 8 TPC-H queries on both engines, with the open dataset.</li>
              <li><a class="text-[#F27D26] underline" href="/data-engineering/pipeline-replay-test-kit">Pipeline Replay Test Kit</a>: check whether an AI-written pipeline survives duplicated and late batches.</li>
              <li><a class="text-[#F27D26] underline" href="/data-engineering/agent-least-privilege-kit">Agent Least-Privilege Kit</a>: derive minimal GRANTs for a data agent from its own query log.</li>
              <li><a class="text-[#F27D26] underline" href="/data-engineering/mcp-database-injection-kit">MCP Database Injection Kit</a>: find SQL injection patterns in a Python MCP database server and test the fix with 5 payloads.</li>
            </ul>
          </div>
          <div class="mt-12 text-left">
            <a href="/start-here" class="text-[10px] uppercase font-bold font-mono tracking-widest text-[#F27D26] hover:underline">&larr; Back to home</a>
          </div>
        </div>
      </section>
    `
  },
  {
    path: "/safe-ai",
    title: "AI Systems Security — Technical Resources — Leandro Calado Ferreira",
    description: "Technical analysis of LLM vulnerabilities, indirect prompt injection, security guardrails and test harnesses for AI systems.",
    canonical: "https://leandrocaladoferreira.com/safe-ai",
    schemaType: "SemanticHub",
    htmlContent: `
      <section class="py-24 px-6 text-[#F5F5F0]">
        <div class="max-w-3xl mx-auto">
          <span class="text-[#F27D26] uppercase font-bold text-[10px] tracking-widest">AI Security Resources</span>
          <h1 class="text-4xl font-light italic mt-3 mb-6 font-serif">AI Systems Security</h1>
          <div class="prose prose-invert text-gray-300 text-sm leading-relaxed space-y-6">
            <p>Agents that consume untrusted pages or documents can encounter <strong>indirect prompt injection</strong>, where malicious content attempts to redirect the agent's behavior.</p>
            <p>To reduce risk, engineering teams can use <strong>structured security tests</strong>, sandboxes, tool authorization and output validation before allowing agents to interact with business systems.</p>
          </div>
          <div class="mt-12 text-left">
            <a href="/start-here" class="text-[10px] uppercase font-bold font-mono tracking-widest text-[#F27D26] hover:underline">&larr; Back to home</a>
          </div>
        </div>
      </section>
    `
  },
  {
    path: "/automation",
    title: "Workflow Automation with n8n — Leandro Calado Ferreira",
    description: "Explore workflow automation using n8n, APIs, webhooks and transaction integrations such as Stripe.",
    canonical: "https://leandrocaladoferreira.com/automation",
    schemaType: "SemanticHub",
    htmlContent: `
      <section class="py-24 px-6 text-[#F5F5F0]">
        <div class="max-w-3xl mx-auto">
          <span class="text-[#F27D26] uppercase font-bold text-[10px] tracking-widest">Workflow Automation Resources</span>
          <h1 class="text-4xl font-light italic mt-3 mb-6 font-serif">Business Process Automation</h1>
          <div class="prose prose-invert text-gray-300 text-sm leading-relaxed space-y-6">
            <p>Reliable business workflows benefit from fault-tolerant designs. Integrations among <strong>n8n</strong>, transaction APIs such as <strong>Stripe</strong>, and autonomous agents can reduce manual work when backed by clear contracts and observability.</p>
          </div>
          <div class="mt-12 text-left">
            <a href="/start-here" class="text-[10px] uppercase font-bold font-mono tracking-widest text-[#F27D26] hover:underline">&larr; Back to home</a>
          </div>
        </div>
      </section>
    `
  },
  {
    path: "/books/harness-engineering-ai-coding-agents",
    title: "Harness Engineering Book for AI Agents | Leandro Calado",
    description: "Looking for a practical Harness Engineering book? Build reliable AI coding agents with permissions, sandboxes, memory control, tests, CI gates and rollback.",
    canonical: "https://leandrocaladoferreira.com/books/harness-engineering-ai-coding-agents",
    schemaType: "HarnessBook",
    htmlContent: `
      <section class="py-20 px-6 max-w-4xl mx-auto text-left">
        <span class="text-[#F27D26] uppercase font-bold text-xs tracking-widest font-mono">Book · Claude Code · Cursor · Codex</span>
        <h1 class="text-4xl sm:text-5xl font-light italic mt-3 mb-4 font-serif text-white leading-tight">Your CLAUDE.md is a request. A gate is a rule.</h1>
        <p class="text-gray-400 text-sm mb-8">Harness Engineering for AI Coding Agents, by <a href="/about" class="text-[#F27D26] underline">Leandro Calado</a>, data engineer and author of books on data engineering, LLMs and AI agents</p>
        <p class="text-gray-300 text-lg leading-relaxed mb-4">Your AGENTS.md says "never touch migrations/". Which line of code makes that true?</p>
        <p class="text-gray-300 text-lg leading-relaxed mb-4">For most teams, none. The rule lives in a Markdown file the agent reads at the start of a session, and the agent usually follows it. Usually is what you get from a prompt.</p>
        <p class="text-gray-300 text-lg leading-relaxed mb-8">Harness engineering treats a coding agent like a capable contractor with no context: you write the rules down, and you also build the checks that reject work that breaks them. <strong class="text-white">Harness Engineering for AI Coding Agents</strong> shows how to build that layer around Claude Code, Cursor and Codex.</p>
        <div class="flex flex-wrap gap-4">
          <a href="/go/B0GYG3WG4Q?src=site" target="_blank" rel="noopener noreferrer" class="px-6 py-4 bg-[#F27D26] text-white text-xs font-mono uppercase tracking-widest font-bold hover:bg-[#d96613] transition-colors rounded-sm">Get the book on Amazon</a>
          <a href="/harness-engineering/ai-agent-security-checklist" class="px-6 py-4 border border-[#F27D26]/50 text-[#F27D26] text-xs font-mono uppercase tracking-widest font-bold rounded-sm">Free AI Agent Security Checklist</a>
        </div>
      </section>

      <section class="py-16 border-t border-white/5 px-6 max-w-4xl mx-auto text-left">
        <h2 class="text-2xl font-light italic font-serif text-white mb-6">Stop arguing with prompts. Make the merge fail.</h2>
        <p class="text-gray-400 text-sm leading-relaxed mb-4">Here is the "never touch migrations/" rule turned into a check. It reads the files changed on the branch and exits with an error if any of them sits on a protected path. Python standard library only.</p>
        <pre style="background:#0a0a0a;border:1px solid rgba(255,255,255,.12);padding:16px;overflow-x:auto;font-size:13px;line-height:1.5;color:#d6d6d6;border-radius:4px"><code>import fnmatch
import subprocess
import sys

# The same rule you wrote in AGENTS.md, now as data a machine checks.
PROTECTED = ["migrations/*", ".github/workflows/*", "*.env", "infra/prod/*"]

def changed_files(base="origin/main"):
    out = subprocess.run(["git", "diff", "--name-only", f"{base}...HEAD"],
                         capture_output=True, text=True, check=True).stdout
    return [line for line in out.splitlines() if line]

def violations(files, patterns=PROTECTED):
    return [f for f in files if any(fnmatch.fnmatch(f, p) for p in patterns)]

if __name__ == "__main__":
    files = sys.argv[1:] or changed_files()
    blocked = violations(files)
    for f in blocked:
        print(f"BLOCKED: protected path changed: {f}")
    sys.exit(1 if blocked else 0)</code></pre>
        <p class="text-gray-400 text-sm leading-relaxed mb-4">Try it without a repository: <code>python protected_paths_gate.py src/app.py migrations/0042_drop_users.sql</code> prints <code>BLOCKED: protected path changed: migrations/0042_drop_users.sql</code> and exits with code 1. Make it a required CI check and the branch cannot merge, whether a person or an agent wrote the change.</p>
        <h3 class="text-lg font-bold text-[#F27D26] mt-8 mb-2 font-mono">Where this take is wrong</h3>
        <p class="text-gray-400 text-sm leading-relaxed mb-4">AGENTS.md still earns its place. It is the agent's context, it cuts down the wrong attempts before any check runs, and the book starts with it. Paths are also the easy case: "don't weaken the tests" cannot be checked with a glob, which is why the book adds a coverage differential gate and security scans on top. The rule file and the gate do different jobs, and you need both.</p>
        <p class="text-gray-400 text-sm leading-relaxed mb-4">Free reading on the same gap: <a href="/books/from-demo-to-production" class="text-[#F27D26] underline">why agent demos die in production</a> (run one agent ten times on the same input and compare), and <a href="/books/mcp-in-production-2026" class="text-[#F27D26] underline">how to ship MCP servers with scoped authorization</a>.</p>
      </section>

      <section class="py-16 border-t border-white/5 px-6 max-w-4xl mx-auto text-left">
        <h2 class="text-2xl font-light italic font-serif text-white mb-6">What you build in the book</h2>
        <ul class="space-y-4 text-sm text-gray-300 list-disc pl-5">
          <li>Write an AGENTS.md "constitution" with allowed folders, prohibited operations and the structure every change must follow.</li>
          <li>Turn a vague prompt into a task spec in YAML that the agent has to satisfy before anyone reviews the diff.</li>
          <li>Run plan-verify-execute loops, so the proposed change is checked before anything is written to disk.</li>
          <li>Gate every change with Bandit security scans, Mypy, Ruff and a coverage differential that catches tests quietly getting weaker.</li>
          <li>Wire the checks into CI so a failing check blocks the merge, whoever wrote the code.</li>
          <li>Set tool permissions and sandboxes, so the agent's reach matches the task in front of it.</li>
          <li>Control what the agent remembers between sessions instead of letting context pile up.</li>
          <li>Plan rollback before the agent ships, so the bad change has a way back.</li>
          <li>Apply the same harness to multi-agent coding workflows, where one agent's output becomes another agent's input.</li>
          <li>Use the same allowed-folder rules to keep an agent out of <code>migrations/</code>, workflow files and production infra, enforced by checks instead of reminders.</li>
        </ul>
        <p class="text-gray-400 text-sm leading-relaxed mt-6">Running agents on data platforms rather than application code? The sibling book <a href="/books/harness-engineering-data-agents-databricks" class="text-[#F27D26] underline">Harness Engineering for Data Agents on Databricks</a> applies the same idea to catalogs, pipelines and data contracts, with a free first chapter.</p>
      </section>

      <section class="py-16 border-t border-white/5 px-6 max-w-4xl mx-auto text-left">
        <h2 class="text-3xl font-light italic font-serif text-white mb-8">Frequently Asked Questions</h2>
        <div class="space-y-8">
          <div>
            <h3 class="text-lg font-bold text-[#F27D26] mb-2 font-mono">What is a harness engineering book?</h3>
            <p class="text-gray-300 text-sm leading-relaxed">A harness engineering book explains how to design the control layer around AI agents, including prompts, tools, permissions, memory, tests, CI gates, observability, and production guardrails.</p>
          </div>
          <div>
            <h3 class="text-lg font-bold text-[#F27D26] mb-2 font-mono">Is a CLAUDE.md or AGENTS.md file enough to keep a coding agent safe?</h3>
            <p class="text-gray-300 text-sm leading-relaxed">It tells the agent what you want, and the agent can still do something else. A rule becomes enforced when a check (a hook, a permission, a test or a required CI job) rejects the change that breaks it. The book uses both: AGENTS.md for intent, gates for enforcement.</p>
          </div>
          <div>
            <h3 class="text-lg font-bold text-[#F27D26] mb-2 font-mono">Does the book cover Claude Code and Cursor AI?</h3>
            <p class="text-gray-300 text-sm leading-relaxed">Yes. It covers Claude Code, Cursor and Codex, and shows how to put automated gates and verification routines around their output so changes that fail a check are rejected.</p>
          </div>
          <div>
            <h3 class="text-lg font-bold text-[#F27D26] mb-2 font-mono">Who is Leandro Calado?</h3>
            <p class="text-gray-300 text-sm leading-relaxed">Leandro Calado is a data engineer and technical author who writes about data engineering, LLMs on data and autonomous AI agents, with code you can run. More on the <a href="/about" class="text-[#F27D26] underline">about page</a>.</p>
          </div>
          <div>
            <h3 class="text-lg font-bold text-[#F27D26] mb-2 font-mono">Is this book for production-ready AI agent workflows?</h3>
            <p class="text-gray-300 text-sm leading-relaxed">Yes. It moves past prototypes and vibe coding to production guardrails, validation loops, coverage differential gates and sandboxing for AI-written code.</p>
          </div>
        </div>
      </section>
      <section class="py-12 border-t border-white/5 px-6 max-w-4xl mx-auto text-left">
        <a href="/go/B0GYG3WG4Q?src=site" target="_blank" rel="noopener noreferrer" class="inline-block px-6 py-4 bg-[#F27D26] text-white text-xs font-mono uppercase tracking-widest font-bold rounded-sm">Get Harness Engineering for AI Coding Agents</a>
        <p class="text-gray-500 text-xs mt-4">Free tools from the same author: <a href="https://huggingface.co/spaces/lcaladoferreira/ai-agent-security-scorecard" target="_blank" rel="noopener" class="underline">AI Agent Security Scorecard</a> and <a href="https://huggingface.co/spaces/lcaladoferreira/mcp-config-security-scan" target="_blank" rel="noopener" class="underline">MCP Config Security Scan</a> on Hugging Face.</p>
      </section>
    `
  },
  ...crimeIndexRoutes,
  ...crimeArticleRoutes,
  ...whistleblowingRoutes,
  ...museSentinelRoutes,
  ...harnessChecklistRoutes
];

function generatePersonSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    "@id": "https://leandrocaladoferreira.com/#person",
    "name": "Leandro Calado Ferreira",
    "alternateName": "Leandro Calado",
    "url": "https://leandrocaladoferreira.com",
    "jobTitle": "Data Engineer and Technical Author",
    "legalName": "Leandro Calado Ferreira",
    "worksFor": {
      "@type": "Organization",
      "name": "LCF Consulting",
      "url": "https://leandrocaladoferreira.com/#contato"
    },
    "alumniOf": [
      {
        "@type": "EducationalOrganization",
        "name": "Universidade de São Paulo",
        "alternateName": "USP"
      },
      {
        "@type": "EducationalOrganization",
        "name": "Pontifícia Universidade Católica de São Paulo",
        "alternateName": "PUC-SP"
      }
    ],
    "knowsAbout": [
      "Data Engineering",
      "Autonomous AI Agents",
      "AI Agents on Production Data",
      "LLM Engineering with Python",
      "Text-to-SQL",
      "Harness Engineering",
      "Model Context Protocol (MCP)",
      "Databricks",
      "AWS Glue and PySpark",
      "Vector Databases and RAG",
      "AI Agent Security",
      "Prompt Injection Defense"
    ],
    "description": "Leandro Calado Ferreira, who signs his books as Leandro Calado, is a data engineer and technical author. He writes about data engineering, LLMs applied to data and autonomous AI agents, and publishes tests and free tools that show how agents behave on real data. He founded LCF Consulting.",
    "sameAs": [
      "https://www.linkedin.com/in/lcaladoferreira/",
      "https://github.com/lcaladoferreira",
      "https://huggingface.co/lcaladoferreira",
      "https://leandrocaladoferreira.medium.com/",
      "https://leandrocalado.jusbrasil.com.br/",
      "https://www.amazon.com/author/leandrocalado",
      "https://www.abebooks.com/author/b0dctm3lgp/leandro-calado",
      "http://lattes.cnpq.br/0050162670485497"
    ]
  };
}

function generateBooksSchema() {
  const person = generatePersonSchema();
  const bookEntities = booksData.map((book) => ({
    "@type": "Book",
    "name": book.title,
    "asin": book.asin,
    "isbn": book.isbn,
    "url": book.link,
    "author": {
      "@type": "Person",
      "@id": "https://leandrocaladoferreira.com/#person",
      "name": "Leandro Calado Ferreira"
    },
    "description": book.description,
    "inLanguage": book.lang === "Inglês" ? "en" : book.lang === "Espanhol" ? "es" : book.lang === "Alemão" ? "de" : "pt"
  }));

  return {
    "@context": "https://schema.org",
    "@graph": [
      person,
      {
        "@type": "CollectionPage",
        "@id": "https://leandrocaladoferreira.com/books/#collection",
        "url": "https://leandrocaladoferreira.com/books",
        "name": "Biblioteca Técnica Internacional de Leandro Calado Ferreira",
        "description": "Catálogo completo de livros de Engenharia de Dados, Nuvem e IA publicados na Amazon KDP por Leandro Calado Ferreira.",
        "about": person,
        "hasPart": bookEntities
      }
    ]
  };
}

function generateArticlesSchema() {
  const person = generatePersonSchema();
  const articleEntities = articlesData.map((art) => ({
    "@type": "Article",
    "headline": art.title,
    "url": art.link,
    "author": {
      "@type": "Person",
      "@id": "https://leandrocaladoferreira.com/#person",
      "name": "Leandro Calado Ferreira"
    },
    "publisher": {
      "@type": "Organization",
      "name": art.platform,
      "url": art.platform === "Medium" ? "https://leandrocaladoferreira.medium.com" : "https://leandrocalado.jusbrasil.com.br"
    },
    "description": art.excerpt,
    "inLanguage": art.platform === "Medium" ? "en" : "pt"
  }));

  return {
    "@context": "https://schema.org",
    "@graph": [
      person,
      {
        "@type": "CollectionPage",
        "@id": "https://leandrocaladoferreira.com/articles/#collection",
        "url": "https://leandrocaladoferreira.com/articles",
        "name": "Trabalhos, Ensaios e Artigos de Leandro Calado Ferreira",
        "description": "Arquivo completo de manifestos regulatórios e técnicos de Leandro Calado publicados no Jusbrasil e Medium.",
        "about": person,
        "hasPart": articleEntities
      }
    ]
  };
}

function generateAICrimeSchema(schemaType: string) {
  const person = generatePersonSchema();
  const parts = schemaType.split(":");
  const language = (parts[1] || "en") as AICrimeLanguage;
  const baseArticle = parts[0] === "AICrime" && parts[2]
    ? aiCrimeCases.find((item) => item.slug === parts[2])
    : undefined;
  const article = baseArticle ? localizeAICrimeCase(baseArticle, language) : undefined;
  const articlePublishedIso = baseArticle
    ? new Date(`${baseArticle.published} UTC`).toISOString().slice(0, 10)
    : "2026-09-03";
  const t = aiCrimeUi[language];
  const archivePath = getLocalizedAICrimePath(AI_CRIME_BASE_PATH, language);

  if (!article) {
    return {
      "@context": "https://schema.org",
      "@graph": [
        person,
        {
          "@type": "CollectionPage",
          "@id": `https://leandrocaladoferreira.com${archivePath}/#collection`,
          "url": `https://leandrocaladoferreira.com${archivePath}`,
          "name": t.archiveName,
          "description": t.heroDescription,
          "inLanguage": language,
          "author": { "@type": "Person", "name": "Leandro Calado" },
          "hasPart": aiCrimeCases.map((item) => ({
            "@type": "Article",
            "headline": localizeAICrimeCase(item, language).title,
            "url": `https://leandrocaladoferreira.com${getLocalizedAICrimePath(`${AI_CRIME_BASE_PATH}/${item.slug}`, language)}`,
          })),
        },
        {
          "@type": "FAQPage",
          "mainEntity": t.faq.map((entry) => ({
            "@type": "Question",
            "name": entry.question,
            "acceptedAnswer": { "@type": "Answer", "text": entry.answer },
          })),
        },
        {
          "@type": "Book",
          "name": "Nobody Told It to Lie",
          "author": { "@type": "Person", "name": "Leandro Calado" },
          "asin": "B0HHHDL9TB",
          "url": AI_CRIME_BOOK_URL,
          "inLanguage": "en",
        },
      ],
    };
  }

  const url = `https://leandrocaladoferreira.com${getLocalizedAICrimePath(`${AI_CRIME_BASE_PATH}/${article.slug}`, language)}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      person,
      {
        "@type": "NewsArticle",
        "@id": `${url}/#article`,
        "url": url,
        "headline": article.title,
        "description": article.excerpt,
        ...(article.featuredImage ? {
          "image": {
            "@type": "ImageObject",
            "url": `https://leandrocaladoferreira.com${article.featuredImage.url}`,
            "width": article.featuredImage.width,
            "height": article.featuredImage.height,
          },
        } : {}),
        "datePublished": articlePublishedIso,
        "dateModified": articlePublishedIso,
        "inLanguage": language,
        "author": { "@type": "Person", "@id": "https://leandrocaladoferreira.com/#person", "name": "Leandro Calado Ferreira", "alternateName": "Leandro Calado", "url": "https://leandrocaladoferreira.com/" },
        "publisher": { "@type": "Organization", "name": "LCF Consulting", "url": "https://leandrocaladoferreira.com" },
        "articleSection": "The AI Crime Files",
        "keywords": article.keywords.join(", "),
        "citation": article.sources.map((source) => source.url),
        "about": [article.criminalConduct, article.autonomy],
      },
      {
        "@type": "BreadcrumbList",
        "itemListElement": [
          { "@type": "ListItem", "position": 1, "name": "Home", "item": "https://leandrocaladoferreira.com/" },
          { "@type": "ListItem", "position": 2, "name": t.archiveName, "item": `https://leandrocaladoferreira.com${archivePath}` },
          { "@type": "ListItem", "position": 3, "name": `Case ${article.caseNumber}`, "item": url },
        ],
      },
    ],
  };
}

function generateHarnessExplainerSchema(schemaType: string) {
  const language = (schemaType.split(':')[1] || 'en') as AICrimeLanguage;
  const copy = whistleblowingCopy[language];
  const url = `https://leandrocaladoferreira.com${whistleblowingHref(language)}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      generatePersonSchema(),
      {
        '@type': 'TechArticle', '@id': `${url}/#article`, url,
        headline: copy.title, description: copy.description,
        mainEntityOfPage: url, inLanguage: language,
        datePublished: '2026-09-08', dateModified: '2026-09-08',
        author: { '@type': 'Person', name: 'Leandro Calado', url: 'https://leandrocaladoferreira.com' },
        publisher: { '@type': 'Organization', name: 'LCF Consulting', url: 'https://leandrocaladoferreira.com' },
        image: { '@type': 'ImageObject', url: `https://leandrocaladoferreira.com${whistleblowingImage}`, width: 1600, height: 900 },
        articleSection: 'Harness Engineering · The AI Crime Files',
        keywords: ['Harness Engineering', 'AI agent whistleblowing', 'AI swarm governance', 'multi-agent systems', 'reward hacking', 'agent escalation', 'AI agent guardrails'],
        citation: ['https://arxiv.org/html/2609.04170v1', 'https://indianexpress.com/article/technology/artificial-intelligence/ai-agents-google-deepmind-paper-key-findings-10868387/'],
      },
      {
        '@type': 'BreadcrumbList', itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://leandrocaladoferreira.com/' },
          { '@type': 'ListItem', position: 2, name: 'The AI Crime Files', item: `https://leandrocaladoferreira.com${getLocalizedAICrimePath(AI_CRIME_BASE_PATH, language)}` },
          { '@type': 'ListItem', position: 3, name: copy.title, item: url },
        ]
      },
      {
        '@type': 'FAQPage', mainEntity: copy.faq.map((item) => ({ '@type': 'Question', name: item.question, acceptedAnswer: { '@type': 'Answer', text: item.answer } }))
      }
    ]
  };
}

function generateMuseSentinelSchema(schemaType: string) {
  const language = (schemaType.split(':')[1] || 'en') as AICrimeLanguage;
  const copy = museSentinelCopy[language];
  const url = `https://leandrocaladoferreira.com${museSentinelHref(language)}`;
  return { '@context': 'https://schema.org', '@graph': [generatePersonSchema(), {
    '@type': 'TechArticle', '@id': `${url}/#article`, url, headline: copy.title, description: copy.description,
    mainEntityOfPage: url, inLanguage: language, datePublished: '2026-09-09', dateModified: '2026-09-09',
    author: { '@type': 'Person', name: 'Leandro Calado', url: 'https://leandrocaladoferreira.com' },
    publisher: { '@type': 'Organization', name: 'LCF Consulting', url: 'https://leandrocaladoferreira.com' },
    image: { '@type': 'ImageObject', url: `https://leandrocaladoferreira.com${museSentinelImage}`, width: 1600, height: 900 },
    articleSection: 'Harness Engineering · The AI Crime Files',
    keywords: ['Meta Muse Sentinel', 'AI agent supervision', 'Harness Engineering', 'AI agent permission authority', 'Secure VM', 'prompt injection protection', 'AI agent guardrails', 'human-in-the-loop approval'],
    citation: ['https://research.meta.ai/blog/security-and-safety-for-ai-agents-our-approach-with-muse','https://www.reuters.com/business/meta-launches-ai-agent-that-can-access-other-apps-send-emails-make-payments-2026-09-08/','https://www.wired.com/story/meta-releases-muse-a-personal-ai-agent-with-privacy-built-into-it/','https://apnews.com/article/meta-muse-ai-agent-3a4572eb4cf4e95d8a0dfdad6e6ca065']
  }, { '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://leandrocaladoferreira.com/' },
    { '@type': 'ListItem', position: 2, name: 'The AI Crime Files', item: `https://leandrocaladoferreira.com${getLocalizedAICrimePath(AI_CRIME_BASE_PATH, language)}` },
    { '@type': 'ListItem', position: 3, name: copy.title, item: url }
  ] }, { '@type': 'FAQPage', mainEntity: copy.faq.map((item) => ({ '@type': 'Question', name: item.question, acceptedAnswer: { '@type': 'Answer', text: item.answer } })) }] };
}

function generateHarnessChecklistSchema(schemaType: string) {
  const language = (schemaType.split(':')[1] || 'en') as AICrimeLanguage;
  const copy = harnessChecklistCopy[language];
  const url = `https://leandrocaladoferreira.com${harnessChecklistHref(language)}`;
  return { '@context': 'https://schema.org', '@graph': [generatePersonSchema(), {
    '@type': 'TechArticle', '@id': `${url}/#article`, url, headline: copy.title, description: copy.description,
    mainEntityOfPage: url, inLanguage: language, datePublished: '2026-09-10', dateModified: '2026-09-10',
    author: { '@type': 'Person', name: 'Leandro Calado', url: 'https://leandrocaladoferreira.com' },
    publisher: { '@type': 'Organization', name: 'LCF Consulting', url: 'https://leandrocaladoferreira.com' },
    image: { '@type': 'ImageObject', url: `https://leandrocaladoferreira.com${harnessChecklistImage}`, width: 1600, height: 900 },
    articleSection: 'Harness Engineering · AI Agent Security',
    keywords: ['AI agent security checklist','Harness Engineering','AI coding agent security','MCP security','agent skills security','AI agent permissions','sandboxing','memory isolation','approval gates','rollback'],
    citation: ['https://arxiv.org/html/2609.07360','https://github.com/redhat-community-ai-tools/harness-eval','https://github.com/Benkapner/harness-eval-experiments']
  }, { '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://leandrocaladoferreira.com/' },
    { '@type': 'ListItem', position: 2, name: 'Harness Engineering Book', item: 'https://leandrocaladoferreira.com/books/harness-engineering-ai-coding-agents' },
    { '@type': 'ListItem', position: 3, name: copy.title, item: url }
  ] }, { '@type': 'FAQPage', mainEntity: copy.faq.map((item) => ({ '@type': 'Question', name: item.question, acceptedAnswer: { '@type': 'Answer', text: item.answer } })) }] };
}

function generateSchemaForRoute(schemaType: string) {
  const person = generatePersonSchema();
  if (schemaType === "HarnessBook") {
    return JSON.stringify({
      "@context": "https://schema.org",
      "@graph": [
        person,
        {
          "@type": "Book",
          "@id": "https://leandrocaladoferreira.com/books/harness-engineering-ai-coding-agents/#book",
          "name": "Harness Engineering for AI Coding Agents",
          "alternateName": "Harness Engineering Book",
          "author": { "@id": "https://leandrocaladoferreira.com/#person" },
          "sameAs": "https://www.amazon.com/dp/B0GYG3WG4Q",
          "description": "Read Harness Engineering for AI Coding Agents by Leandro Calado, a practical harness engineering book about Claude Code, Cursor, Codex, multi-agent coding workflows, guardrails, tests, CI gates, memory control, tool permissions, and production-ready AI agent systems.",
          "inLanguage": "en",
          "bookFormat": "EBook",
          "publisher": {
            "@type": "Organization",
            "name": "LCF Consulting",
            "url": "https://leandrocaladoferreira.com"
          },
          "url": "https://leandrocaladoferreira.com/books/harness-engineering-ai-coding-agents",
          "keywords": [
            "Harness Engineering Book",
            "AI Coding Agents",
            "Claude Code",
            "Cursor AI",
            "Codex",
            "Vibe Coding",
            "Multi-Agent Coding Workflows",
            "Guardrails",
            "Tests",
            "CI Gates",
            "Memory Control",
            "Tool Permissions",
            "Production-Ready Software Delivery"
          ]
        },
        {
          "@type": "BreadcrumbList",
          "@id": "https://leandrocaladoferreira.com/books/harness-engineering-ai-coding-agents/#breadcrumbs",
          "itemListElement": [
            {
              "@type": "ListItem",
              "position": 1,
              "name": "Home",
              "item": "https://leandrocaladoferreira.com/"
            },
            {
              "@type": "ListItem",
              "position": 2,
              "name": "Books",
              "item": "https://leandrocaladoferreira.com/books"
            },
            {
              "@type": "ListItem",
              "position": 3,
              "name": "Harness Engineering Book",
              "item": "https://leandrocaladoferreira.com/books/harness-engineering-ai-coding-agents"
            }
          ]
        }
      ]
    }, null, 2);
  }
  if (schemaType === "Books") {
    return JSON.stringify(generateBooksSchema(), null, 2);
  }
  if (schemaType === "Articles") {
    return JSON.stringify(generateArticlesSchema(), null, 2);
  }
  if (schemaType.startsWith("AICrimeIndex:") || schemaType.startsWith("AICrime:")) {
    return JSON.stringify(generateAICrimeSchema(schemaType), null, 2);
  }
  if (schemaType.startsWith('HarnessExplainer:')) {
    return JSON.stringify(generateHarnessExplainerSchema(schemaType), null, 2);
  }
  if (schemaType.startsWith('MuseSentinel:')) {
    return JSON.stringify(generateMuseSentinelSchema(schemaType), null, 2);
  }
  if (schemaType.startsWith('HarnessChecklist:')) {
    return JSON.stringify(generateHarnessChecklistSchema(schemaType), null, 2);
  }

  if (schemaType === 'ProfilePage') {
    return JSON.stringify({
      "@context": "https://schema.org",
      "@type": "ProfilePage",
      "@id": "https://leandrocaladoferreira.com/about#profile",
      "url": "https://leandrocaladoferreira.com/about",
      "name": "Who is Leandro Calado?",
      "inLanguage": "en",
      "dateModified": "2026-12-05",
      "mainEntity": person
    }, null, 2);
  }

  // General WebPage schemas pointing back to Leandro
  return JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      person,
      {
        "@type": "WebPage",
        "name": schemaType + " Page",
        "author": {
          "@type": "Person",
          "name": "Leandro Calado Ferreira"
        }
      }
    ]
  }, null, 2);
}

function run() {
  console.log("Starting static pre-rendering build script...");
  const distDir = path.join(process.cwd(), "dist");
  const templatePath = path.join(distDir, "index.html");

  if (!fs.existsSync(templatePath)) {
    console.error(`Build assets template not found at ${templatePath}. Ensure 'vite build' completed successfully!`);
    process.exit(1);
  }

  const baseHtml = fs.readFileSync(templatePath, "utf-8");

  routes.forEach((route) => {
    let rewrittenHtml = baseHtml;

    if ("language" in route && route.language) {
      const htmlLanguage = route.language === "pt" ? "pt-BR" : route.language;
      rewrittenHtml = rewrittenHtml.replace(/<html lang=".*?">/, `<html lang="${htmlLanguage}">`);
    }

    // 1. Replace Title
    rewrittenHtml = rewrittenHtml.replace(
      /<title>.*?<\/title>/,
      `<title>${route.title}</title>`
    );

    // 2. Replace Meta Description
    rewrittenHtml = rewrittenHtml.replace(
      /<meta name="description" content=".*?" \/>/,
      `<meta name="description" content="${route.description}" />`
    );

    // 3. Inject Canonical Link (or replace existing if there was one, if not insert before head closing)
    const canonicalLink = `<link rel="canonical" href="${route.canonical}" />`;
    if (rewrittenHtml.includes('rel="canonical"')) {
      rewrittenHtml = rewrittenHtml.replace(/<link rel="canonical" href=".*?" \/>/, canonicalLink);
    } else {
      rewrittenHtml = rewrittenHtml.replace("</head>", `  ${canonicalLink}\n  </head>`);
    }

    if ("alternates" in route && route.alternates) {
      const alternateLinks = route.alternates
        .map((alternate) => `<link rel="alternate" hreflang="${alternate.language}" href="${alternate.href}" />`)
        .join("\n  ");
      rewrittenHtml = rewrittenHtml.replace("</head>", `  ${alternateLinks}\n  </head>`);
    }

    // 4. Update Open Graph values
    rewrittenHtml = rewrittenHtml.replace(
      /<meta property="og:title" content=".*?" \/>/,
      `<meta property="og:title" content="${route.title}" />`
    );
    rewrittenHtml = rewrittenHtml.replace(
      /<meta property="og:description" content=".*?" \/>/,
      `<meta property="og:description" content="${route.description}" />`
    );
    rewrittenHtml = rewrittenHtml.replace(
      /<meta property="og:url" content=".*?" \/>/,
      `<meta property="og:url" content="${route.canonical}" />`
    );
    if ("ogType" in route && route.ogType) {
      rewrittenHtml = rewrittenHtml.replace(
        /<meta property="og:type" content=".*?" \/>/,
        `<meta property="og:type" content="${route.ogType}" />`
      );
    }
    const routeImage = "image" in route
      ? route.image as { url: string; width: number; height: number; type: string; alt: string } | undefined
      : undefined;
    if (routeImage) {
      const imageMeta = [
        `<meta property="og:image" content="${routeImage.url}" />`,
        `<meta property="og:image:secure_url" content="${routeImage.url}" />`,
        `<meta property="og:image:type" content="${routeImage.type}" />`,
        `<meta property="og:image:width" content="${routeImage.width}" />`,
        `<meta property="og:image:height" content="${routeImage.height}" />`,
        `<meta property="og:image:alt" content="${escapeHtml(routeImage.alt)}" />`,
        `<meta name="twitter:image" content="${routeImage.url}" />`,
        `<meta name="twitter:image:alt" content="${escapeHtml(routeImage.alt)}" />`,
      ].join("\n    ");
      rewrittenHtml = rewrittenHtml.replace("</head>", `    ${imageMeta}\n  </head>`);
      rewrittenHtml = rewrittenHtml.replace(
        /<meta name="twitter:card" content=".*?" \/>/,
        `<meta name="twitter:card" content="summary_large_image" />`
      );
    }

    // 5. Update Twitter Card values
    rewrittenHtml = rewrittenHtml.replace(
      /<meta name="twitter:title" content=".*?" \/>/,
      `<meta name="twitter:title" content="${route.title}" />`
    );
    rewrittenHtml = rewrittenHtml.replace(
      /<meta name="twitter:description" content=".*?" \/>/,
      `<meta name="twitter:description" content="${route.description}" />`
    );

    // 6. Inject specific JSON-LD structures
    const routeSchema = generateSchemaForRoute(route.schemaType);
    const schemaScriptInjected = `<script type="application/ld+json">\n${routeSchema}\n</script>`;
    
    // Replace the default Person schema with our targeted route schema
    rewrittenHtml = rewrittenHtml.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, schemaScriptInjected);

    // 7. Inject static HTML content inside '#root' for crawler rendering when Javascript is disabled!
    const headerHtml = `
      <header class="fixed top-0 left-0 right-0 z-50 bg-[#0A0A0A]/90 backdrop-blur-xl border-b border-[#2A2A2A] h-20 transition-all">
        <div class="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
          <a href="/" class="flex items-center gap-3 group">
            <div class="w-8 h-8 border border-[#F5F5F0] text-[#F5F5F0] flex items-center justify-center font-bold text-xs rounded-sm">LC</div>
            <span class="text-xs tracking-[0.25em] uppercase font-semibold text-white hidden sm:inline-block">Leandro Calado <span class="opacity-50 text-[10px] font-light">Ferreira</span></span>
          </a>
          <nav class="hidden md:flex items-center gap-8">
            <a href="/about" class="text-[10px] tracking-[0.2em] uppercase text-gray-400 hover:text-white font-medium">ABOUT</a>
            <a href="/start-here" class="text-[10px] tracking-[0.2em] uppercase text-gray-400 hover:text-white font-medium">ECOSYSTEM</a>
            <a href="/books" class="text-[10px] tracking-[0.2em] uppercase text-gray-400 hover:text-white font-medium">BOOKS</a>
            <a href="/ai-crime-files" class="text-[10px] tracking-[0.2em] uppercase text-red-400 hover:text-red-300 font-medium">AI CRIME FILES</a>
            <a href="/articles" class="text-[10px] tracking-[0.2em] uppercase text-gray-400 hover:text-white font-medium">ARTICLES</a>
            <a href="/consulting" class="text-[10px] tracking-[0.2em] uppercase text-gray-400 hover:text-white font-medium">CONSULTING</a>
          </nav>
          <div class="flex items-center gap-3">
            <a href="/consulting" class="px-5 py-2.5 text-[10px] tracking-widest uppercase border border-[#F5F5F0] text-[#F5F5F0] rounded font-semibold hover:bg-white hover:text-black transition-all">Consulting</a>
          </div>
        </div>
      </header>
    `;

    const footerHtml = `
      <footer class="py-16 border-t bg-[#0F0F0F] border-[#2A2A2A]">
        <div class="max-w-7xl mx-auto px-6">
          <div class="flex flex-col md:flex-row justify-between items-start gap-6 pb-10 border-b border-white/5">
            <div>
              <p class="text-2xl font-light italic leading-none mb-1 text-[#F27D26] font-serif">Leandro Calado Ferreira</p>
              <p class="text-[10px] uppercase tracking-wider opacity-60 mt-1 font-mono">Data Engineer • International Technical Author • Harness Engineering</p>
            </div>
            <nav class="flex flex-wrap gap-x-6 gap-y-2 text-[10px] uppercase tracking-widest font-mono font-bold text-gray-400">
              <a href="/about" class="hover:text-white">ABOUT</a>
              <a href="/start-here" class="hover:text-white">ECOSYSTEM</a>
              <a href="/books" class="hover:text-white">BOOKS</a>
              <a href="/ai-crime-files" class="hover:text-red-400">AI CRIME FILES</a>
              <a href="/articles" class="hover:text-white">ARTICLES</a>
              <a href="/consulting" class="hover:text-white">CONSULTING</a>
              <a href="/start-here" class="hover:text-white">START HERE</a>
            </nav>
          </div>
          <div class="flex flex-col sm:flex-row justify-between items-center gap-4 mt-8 text-[11px] opacity-50 font-mono">
            <span>© ${new Date().getFullYear()} Leandro Calado Ferreira. All rights reserved.</span>
            <div class="flex flex-wrap items-center gap-4 text-[#F27D26] font-bold">
              <a href="https://github.com/lcaladoferreira" target="_blank" rel="noopener noreferrer">GitHub</a>
              <a href="https://huggingface.co/lcaladoferreira" target="_blank" rel="noopener noreferrer">Hugging Face</a>
              <a href="https://www.linkedin.com/in/lcaladoferreira/" target="_blank" rel="noopener noreferrer">LinkedIn</a>
              <a href="https://leandrocalado.jusbrasil.com.br/" target="_blank" rel="noopener noreferrer">Jusbrasil</a>
              <a href="https://leandrocaladoferreira.medium.com/" target="_blank" rel="noopener noreferrer">Medium</a>
              <a href="http://lattes.cnpq.br/0050162670485497" target="_blank" rel="noopener noreferrer">Lattes</a>
            </div>
          </div>
        </div>
      </footer>
    `;

    const fullScaffold = `
      <div class="min-h-screen bg-[#0A0A0A] text-[#F5F5F0]">
        ${headerHtml}
        <main class="relative pt-20">
          ${route.htmlContent}
        </main>
        ${footerHtml}
      </div>
    `;

    // Inject the static HTML page skeleton into the #root element for instant crawling & no-JS indexing
    rewrittenHtml = rewrittenHtml.replace(
      '<div id="root"></div>',
      `<div id="root">${fullScaffold}</div>`
    );

    // Save outputs
    if (route.path === "/") {
      fs.writeFileSync(templatePath, rewrittenHtml, "utf-8");
      console.log(`Pre-rendered route [HOME]: /`);
    } else {
      const targetDir = path.join(distDir, route.path);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
      fs.writeFileSync(path.join(targetDir, "index.html"), rewrittenHtml, "utf-8");

      // Also write flat HTML output at dist/[route].html for flat clean-URL static routing platforms (like Vercel)
      const flatFilePath = path.join(distDir, `${route.path}.html`);
      const parentDir = path.dirname(flatFilePath);
      if (!fs.existsSync(parentDir)) {
        fs.mkdirSync(parentDir, { recursive: true });
      }
      fs.writeFileSync(flatFilePath, rewrittenHtml, "utf-8");

      console.log(`Pre-rendered route: ${route.path} (written to nested index.html and flat html file)`);
    }
  });

  console.log("Static pre-rendering successfully completed. Build asset generation finished!");
}

run();
