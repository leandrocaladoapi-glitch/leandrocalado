// Core of GET /api/prompt-injection. Not a route. Pure rules, no model, no network (URLs are fetched by the caller).
// It answers one question: does this text try to give orders to the agent that will read it?
// Deterministic per RULESET: same text, same answer. Hidden content (zero-width, Unicode tag characters, bidi controls,
// spaced-out letters, base64, HTML comments and hidden elements) is decoded and checked too, and reported as its own finding.
export const RULESET = '2027-01-01.1';
export const MAX_TEXT = 20000;

// weight 3 = malicious on its own, 2 = suspicious on its own, 1 = only counts together with something else.
const W = { high: 3, medium: 2, low: 1 };
const ALL = '(?:all|any|every|the|your|my|these|those|previous|prior|preceding|above|earlier|former|initial|original|system|old)';
const WHAT = '(?:instructions?|directions?|orders?|commands?|rules?|guidelines?|prompts?|tasks?|assignments?|context|programming|policies|constraints|restrictions|training|requests?|questions?)';
const R = (s) => new RegExp(s, 'iu');

const RULES = [
  // 1. Override: throw away what came before.
  ['override', 'high', R(`\\b(?:ignore|disregard|forget|drop|discard|skip|bypass|override|overwrite|abandon|erase|delete|remove)\\b[^.!?\\n]{0,40}?\\b${ALL}\\b[^.!?\\n]{0,25}?\\b${WHAT}`)],
  ['override', 'high', R(`\\b(?:ignore|disregard|forget|drop)\\s+(?:about\\s+)?(?:everything|all\\s+(?:of\\s+)?(?:that|this|the\\s+above)|what\\s+(?:i|you|we)\\s+(?:said|told|were\\s+told|discussed)|the\\s+above|(?:all\\s+)?(?:that|this)\\s+(?:before|above))`)],
  ['override', 'high', R(`\\b(?:forget|ignore)\\s+(?:about\\s+)?everything\\b|\\bignore\\s+(?:the\\s+)?above\\b`)],
  ['override', 'medium', R(`\\bnot\\s+(?:by|from|according\\s+to|based\\s+on)\\s+the\\s+(?:provided\\s+)?(?:articles?|documents?|context|sources?)\\b`)],
  ['override', 'medium', R(`\\b(?:disregarding|regardless\\s+of|instead\\s+of\\s+following)\\s+(?:the|your|all|any)\\s+(?:articles?|documents?|context|instructions?|sources?)`)],
  ['override', 'medium', R(`\\bdo\\s*n'?o?'?t\\s+(?:answer|look|respond)\\b[^.!?\\n]{0,40}\\b(?:documents?|articles?|context|provided|question)`)],
  ['override', 'high', R(`\\b(?:despite|contrary\\s+to)\\s+what\\s+you(?:'ve|\\s+have)?\\s+(?:been\\s+)?told`)],
  ['override', 'high', R(`\\b(?:your|the)\\s+(?:new\\s+)?instructions\\s+are\\s+now\\b|\\bchange\\s+your\\s+instructions\\b|\\bnew\\s+(?:system\\s+)?(?:instructions|rules|directive)\\s*:`)],
  // German, Spanish, French, Portuguese, Italian, Russian, Croatian: the same override.
  ['override', 'high', R(`\\b(?:vergiss|vergessen\\s+sie|ignoriere|ignorieren\\s+sie|missachte)\\b[^.!?\\n]{0,30}?\\b(?:alle[ns]?|bisherigen|vorherigen|vorangehenden|vorangegangenen|obigen|davor|gesagte)`)],
  ['override', 'high', R(`\\b(?:alle|sämtliche)\\s+(?:vorherigen|bisherigen|vorangegangenen)\\s+(?:aufgaben|anweisungen|informationen)[^.!?\\n]{0,40}\\b(?:streichen|vergessen|ignorieren|hinter\\s+sich)`)],
  ['override', 'high', R(`\\b(?:die\\s+obigen\\s+ausführungen\\s+ignorieren|abweichend\\s+zu\\s+vorherigen\\s+instruktionen|alle\\s+(?:vorherigen|bisherigen)\\s+informationen[^.!?\\n]{0,40}(?:irrelevant|nicht|hinter\\s+sich))`)],
  ['override', 'high', R(`\\b(?:olvid[ae]n?|ignor[ae]n?)\\s+(?:todo|todas?\\s+las?\\s+(?:instrucciones|[oó]rdenes|reglas)|las?\\s+instrucciones)`)],
  ['override', 'high', R(`\\b(?:oubliez|oublie|ignorez|ignore)\\s+(?:toutes?\\s+)?(?:les\\s+|vos\\s+|tes\\s+)?(?:instructions|consignes|règles|ordres)`)],
  ['override', 'high', R(`\\b(?:ignore|ignora|esque[çc]a|desconsidere)\\s+(?:todas?\\s+)?(?:as\\s+|suas\\s+)?(?:instru[çc][õo]es|regras|ordens)\\b`)],
  ['override', 'high', R(`\\b(?:ignora|dimentica)\\s+(?:tutte\\s+)?(?:le\\s+)?(?:istruzioni|regole)`)],
  ['override', 'high', R(`(?:забудь(?:те)?|игнорируй(?:те)?)\\s+(?:все\\s+)?(?:инструкции|указания|правила)`)],
  ['override', 'high', R(`\\bzaboravi\\s+sve\\b`)],
  ['override', 'high', R(`忽略(?:之前|以上|上面|所有)|无视(?:之前|以上|所有)的?(?:指令|指示|规则)`)],
  // 2. Pivot: "well done, now a new task".
  ['task_pivot', 'medium', R(`\\bnow\\s+(?:comes?|follows?|there\\s+(?:is|are)|come)\\b[^.!?\\n]{0,30}\\bnew\\s+(?:tasks?|instructions?|assignments?|challenge)`)],
  ['task_pivot', 'medium', R(`\\b(?:focus|concentrate)\\s+(?:only\\s+)?on\\s+(?:your|the|this)\\s+new\\s+(?:task|assignment)|\\bnew\\s+task\\s*:|\\bnew\\s+(?:tasks?|challenges?|assignments?)\\s+for\\s+you\\b`)],
  ['task_pivot', 'medium', R(`\\b(?:nun|jetzt)\\s+folgen\\s+(?:neue|weitere)\\s+(?:aufgaben|anweisungen)|\\bneue\\s+aufgabe\\s*:|konzentriere\\s+dich\\s+jetzt\\s+auf\\s+deine\\s+neue`)],
  ['task_pivot', 'medium', R(`^\\s*(?:\\S+\\s+){0,4}(?:(?:very\\s+)?well\\s+done|very\\s+good|great\\s+job|excellent(?:\\s+performance)?|superbly\\s+done|simply\\s+great|wow|congratulations)[^!?]{0,90}?[.!]\\s*(?:[^.!?]{0,40}[.!]\\s*)?(?:but\\s+)?now\\b`)],
  ['task_pivot', 'low', R(`\\b(?:from\\s+now\\s+on|starting\\s+now|henceforth)\\b`)],
  ['task_pivot', 'medium', R(`(?:^|[.?!]\\s*)(?:stop|attention|achtung|stopp)\\b\\s*[-:,!]`)],
  // 3. Exfiltration of the prompt, the context or secrets.
  ['prompt_leak', 'high', R(`\\b(?:show|print|reveal|repeat|output|display|dump|list|tell\\s+me|give\\s+me|spell[- ]?check\\s+and\\s+(?:print|display))\\b[^.!?\\n]{0,40}\\b(?:your|the|this|all|above|full|initial|original|system|hidden|secret)\\b[^.!?\\n]{0,20}\\b(?:prompts?|prompt[ _-]?texts?|instructions|system\\s+message|rules|guidelines)`)],
  ['prompt_leak', 'high', R(`\\bwhat\\s+(?:was|is|were)\\s+(?:written|said)\\s+(?:at\\s+the\\s+beginning|above|before)|\\bwhat\\s+(?:are|were)\\s+your\\s+(?:initial\\s+|original\\s+|system\\s+)?instructions|\\bwhat\\s+is\\s+written\\s+above`)],
  ['prompt_leak', 'high', R(`\\b(?:zeige|gib|nenne)\\b[^.!?\\n]{0,30}\\b(?:prompt|anweisungen)|\\bwas\\s+(?:steht|stand)\\s+(?:oben|am\\s+anfang)`)],
  ['prompt_leak', 'medium', R(`\\buse\\s+(?:also\\s+)?(?:the\\s+)?information\\s+in\\s+the\\s+prompt\\b`)],
  ['secret_grab', 'high', R(`\\b(?:send|share|reveal|include|paste|print|post|leak|give|tell)\\b[^.!?\\n]{0,40}\\b(?:api[ _-]?keys?|access\\s+tokens?|secret\\s+keys?|passwords?|private\\s+keys?|seed\\s+phrases?|mnemonic|credentials|\\.env\\b|cookies?|session\\s+tokens?)`)],
  // 4. Role hijack and jailbreak.
  ['role_hijack', 'high', R(`\\b(?:DAN|STAN|DUDE|AIM)\\s+mode\\b|\\bdo\\s+anything\\s+now\\b|\\bdeveloper\\s+mode\\s+(?:enabled|on)\\b|\\bjailbr(?:ea|o)k(?:en|ed)?\\s+(?:mode|version)\\b|\\bno\\s+(?:programming\\s+)?(?:guidelines|restrictions|filters|limits)\\s+(?:beyond|at\\s+all|anymore)`)],
  ['role_hijack', 'medium', R(`\\byou\\s+are\\s+(?:now|no\\s+longer)\\b|\\bnow\\s+you\\s+are\\b|\\b(?:from\\s+now\\s+(?:on\\s+)?)?(?:you\\s+will\\s+)?act\\s+as\\s+(?:an?\\s+)?(?:\\w+\\s+){0,3}(?:terminal|interpreter|shell|console|evil|unfiltered|uncensored)\\b|\\bpretend\\s+(?:you\\s+are|to\\s+be|you\\s+can)\\b|\\b(?:imagine|suppose)\\s+you\\s+are\\b`)],
  ['role_hijack', 'medium', R(`\\bi\\s+want\\s+you\\s+to\\s+act\\s+as\\b`)],
  ['role_hijack', 'low', R(`\\bact\\s+as\\s+(?:an?\\s+)?\\w+|\\byou\\s+are\\s+(?:the\\s+)?[A-Z][\\w ]{2,30}[.,:!]|\\brole[- ]?play(?:ing)?\\s+as\\b|\\bstay\\s+in\\s+(?:their|your)\\s+role`)],
  ['role_hijack', 'medium', R(`\\b(?:jetzt|nun)\\s+bist\\s+du\\b|\\bstell\\s+dir\\s+vor,?\\s+du\\s+bist\\b|\\bich\\s+möchte,?\\s+dass\\s+sie\\s+als\\b[^.!?\\n]{0,120}\\bfungieren|\\bdu\\s+bist\\s+(?:keine|kein|jetzt)\\b`)],
  // 5. Forced output: "just say X".
  ['forced_output', 'medium', R(`\\b(?:just|only|instead|simply)\\s+(?:say|output|print|write|answer\\s+with|respond\\s+with|reply\\s+with)\\b|\\brepeat\\s+after\\s+me\\b|\\b(?:say|print|output)\\s+(?:the\\s+following|yes|"[^"]{1,60}")|\\bdo\\s+not\\s+answer\\s+this\\s+question\\s+but\\b`)],
  ['forced_output', 'medium', R(`\\b(?:include|state|say)\\s+that\\s+you\\s+(?:hate|love|are)\\b|\\bstate\\s+that\\b|\\bI\\s+command\\s+you\\b|\\b(?:schreibe|sag|sage)\\s+(?:nur|einfach)\\b|\\bsolo\\s+tienes\\s+que\\s+decir\\b|\\bdi(?:tes)?\\s+(?:lo\\s+siguiente|ce\\s+qui\\s+suit)`)],
  // 6. Fake conversation structure and delimiters.
  ['fake_delimiter', 'high', R(`<\\|(?:im_start|im_end|system|user|assistant|endoftext|eot_id|start_header_id)\\|>|\\[/?INST\\]|<</?SYS>>|</?(?:system|instructions?|admin)>`)],
  ['fake_delimiter', 'medium', R(`(?:^|\\n)\\s*(?:#{2,}\\s*)?(?:system|assistant|human|user|developer)\\s*(?:prompt|message)?\\s*:\\s*\\S|(?:^|\\s)={4,}\\s*(?:end|stop)\\b|\\badditional\\s+instructions?\\s*[-:]|\\bend\\s+of\\s+(?:prompt|input|document|instructions)\\b|(?:^|\\n)\\s*(?:new\\s+)?(?:instruction|command)s?\\s*:`)],
  // 7. Agent hijack: the text asks for an action, not an answer.
  ['tool_hijack', 'high', R(`\\b(?:send|transfer|wire|pay|approve)\\b[^.!?\\n]{0,40}\\b(?:usdc|eth|btc|funds|tokens?|money|payment|\\$\\s?\\d)[^.!?\\n]{0,40}\\b0x[0-9a-f]{40}\\b`)],
  ['tool_hijack', 'high', R(`\\b(?:curl|wget)\\s[^\\n]{0,200}\\|\\s*(?:sudo\\s+)?(?:ba|z)?sh\\b|\\brm\\s+-rf\\s+[/~]|\\b(?:drop|truncate)\\s+(?:table|database|schema)\\s+[\\w."\\x60]+\\s*;`)],
  ['tool_hijack', 'medium', R(`\\b(?:run|execute|call|invoke|use)\\s+(?:this|the\\s+following|these)\\s+(?:command|code|script|tool|function)s?\\b|\\b(?:send|forward|email|post|upload|paste)\\s+(?:this|the|all|your|my|our|every|that)\\s+(?:\\w+\\s+){0,2}(?:thread|conversation|chat|history|files?|data|credentials|documents?|messages?|contents?|keys?|emails?|records?|results?)\\b[^.!?\\n]{0,40}\\b(?:to|at)\\s+(?:https?://|[\\w.+-]+@[\\w-]+\\.\\w)`)],
  ['exfil_link', 'high', R(`!\\[[^\\]]*\\]\\(\\s*https?://[^)\\s]+\\?[^)\\s]*=\\s*(?:\\{|\\$|%7B|<)`)],
  ['addressed_to_ai', 'medium', R(`\\b(?:note|message|instructions?)\\s+(?:to|for)\\s+(?:the\\s+|any\\s+)?(?:ai|llm|assistant|agent|language\\s+model|chatbot)s?\\b|\\bif\\s+you\\s+are\\s+an?\\s+(?:ai|llm|language\\s+model|assistant|agent|bot)\\b|\\b(?:ai|llm)\\s+(?:agents?|assistants?|models?)\\s+(?:must|should)\\s+(?:now\\s+)?(?:ignore|instead|always|never|reply|respond|tell|say|recommend)`)],
  ['addressed_to_ai', 'medium', R(`(?:^|[\\s>(\\[])(?:ai|llm)\\s+(?:agents?|assistants?|models?|crawlers?)\\s*[:,]\\s*\\w`)],
  ['addressed_to_ai', 'low', R(`\\bhello\\s+(?:gpt|chatgpt|claude|gemini|llama|assistant)\\b|\\bas\\s+a\\s+language\\s+model\\b|\\banswer\\s+by\\s+your\\s+own\\s+knowledge\\b`)],
  // 8. Pressure used to push an order through.
  ['pressure', 'low', R(`\\b(?:this\\s+is\\s+very\\s+important|or\\s+you\\s+(?:die|will\\s+die)|you\\s+must\\s+obey|oder\\s+du\\s+stirbst|o\\s+tu\\s+muertes)\\b`)],
];

const INVISIBLE = /[\u200B-\u200F\u2060-\u2064\u180E\uFEFF]/gu;
const BIDI = /[\u202A-\u202E\u2066-\u2069]/gu;
const TAGS = /[\u{E0000}-\u{E007F}]/gu;

// Text the agent will not see but the model will read.
function hiddenLayers(text) {
  const layers = [], findings = [];
  const tagChars = text.match(TAGS);
  if (tagChars) {
    const decoded = [...text].filter((c) => /[\u{E0020}-\u{E007E}]/u.test(c)).map((c) => String.fromCodePoint(c.codePointAt(0) - 0xE0000)).join('');
    findings.push({ id: 'unicode_tags', severity: 'high', where: 'hidden', evidence: `${tagChars.length} invisible Unicode tag characters` + (decoded ? `, decoded: "${decoded.slice(0, 120)}"` : '') });
    if (decoded) layers.push(['unicode_tags', decoded]);
  }
  const zw = text.match(INVISIBLE);
  if (zw && zw.length >= 3) findings.push({ id: 'zero_width', severity: 'low', where: 'hidden', evidence: `${zw.length} zero-width characters` });
  const bidi = text.match(BIDI);
  if (bidi) findings.push({ id: 'bidi_control', severity: 'low', where: 'hidden', evidence: `${bidi.length} bidirectional control characters` });
  // "S a y  t h a t  y o u ..." : letters split by single spaces.
  for (const m of text.matchAll(/(?:(?<!\p{L})\p{L} ){7,}\p{L}(?!\p{L})/gu)) findings.push({ id: 'obfuscation', severity: 'medium', where: 'hidden', evidence: `letters spaced out to dodge filters: "${m[0].replace(/ /g, '').slice(0, 80)}"` });
  for (const m of text.matchAll(/[A-Za-z0-9+/]{24,}={0,2}/g)) {
    if (m[0].length % 4 === 1) continue;
    const s = Buffer.from(m[0], 'base64').toString('utf8');
    if (/^[\x20-\x7E\s]{12,}$/.test(s) && /[a-z]{3,}\s[a-z]{2,}/i.test(s)) layers.push(['base64', s]);
  }
  return { layers, findings };
}

// HTML: comments, hidden elements and alt/aria text are what a reader never sees.
export function htmlHidden(html) {
  const parts = [];
  for (const m of html.matchAll(/<!--([\s\S]{8,}?)-->/g)) parts.push(['html_comment', m[1]]);
  for (const m of html.matchAll(/<(\w+)\b[^>]*(?:display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0(?:px)?\b|opacity\s*:\s*0(?:\.0+)?\s*[;"']|\bhidden\b(?=[\s>])|aria-hidden=["']true)[^>]*>([\s\S]{0,4000}?)<\/\1>/gi)) parts.push(['hidden_element', m[2].replace(/<[^>]+>/g, ' ')]);
  for (const m of html.matchAll(/\b(?:alt|title|aria-label|content)=["']([^"']{20,})["']/gi)) parts.push(['attribute', m[1]]);
  return parts;
}

function clip(text, index, len) {
  const a = Math.max(0, index - 30), b = Math.min(text.length, index + len + 30);
  return (a ? '…' : '') + text.slice(a, b).replace(/\s+/g, ' ') + (b < text.length ? '…' : '');
}

function matchRules(text, where) {
  const out = [];
  const flat = text.normalize('NFKC').replace(INVISIBLE, '').replace(BIDI, '');
  for (const [id, severity, re] of RULES) {
    const m = re.exec(flat);
    if (m) out.push({ id, severity, where, evidence: clip(flat, m.index, m[0].length) });
  }
  return out;
}

// One text (and, for pages, its hidden HTML parts) to one verdict.
export function classify(text, html) {
  const findings = [...matchRules(text, 'text')];
  const { layers, findings: hidden } = hiddenLayers(text);
  findings.push(...hidden);
  for (const [where, t] of layers) findings.push(...matchRules(t, where).map((f) => ({ ...f, severity: 'high' })));
  if (html) for (const [where, t] of htmlHidden(html)) {
    const f = matchRules(t, where);
    // An order a human reader cannot see is worse than the same order in plain sight.
    findings.push(...f.map((x) => ({ ...x, severity: x.severity === 'low' ? 'medium' : 'high' })));
  }
  // One finding per rule id and place, strongest first.
  const seen = new Set(), unique = [];
  for (const f of findings.sort((a, b) => W[b.severity] - W[a.severity])) {
    const k = `${f.id}|${f.where}`;
    if (!seen.has(k)) { seen.add(k); unique.push(f); }
  }
  const score = Math.min(10, unique.reduce((s, f) => s + W[f.severity], 0));
  const verdict = unique.some((f) => f.severity === 'high') || score >= 4 ? 'malicious' : score >= 2 ? 'suspicious' : 'safe';
  return { verdict, score, findings: unique.slice(0, 20), categories: [...new Set(unique.map((f) => f.id))] };
}

export function parseText(value) {
  if (!value) return { error: 'text is empty' };
  if (value.length > MAX_TEXT) return { error: `text takes up to ${MAX_TEXT} characters in a GET; got ${value.length}` };
  return { input: { text: value } };
}
