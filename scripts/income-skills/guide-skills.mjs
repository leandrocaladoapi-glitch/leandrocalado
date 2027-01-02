// Guide for people who already use Claude skills: why a skill is not picked up, measured on Claude Code. Sells the US$9 pack.
// Every number comes from public/downloads/income-skills/skill_listing_check.py on Claude Code 2.1.358, January 1, 2027.
export const SKILLS = {
  slug: 'claude-skills-not-triggering', date: '2027-01-01', modified: '2027-01-01',
  title: 'Claude skills not triggering? Check if Claude can read the description',
  seo: 'Claude Skills Not Triggering? 15 Can Be Too Many',
  desc: 'With a 200K window, my 15th Claude Code skill lost its description. I installed 166 and all of them did. Test results, a free checker and the fixes.',
  answer: 'Claude skills often stop triggering because Claude Code has hidden their descriptions. The skill list gets about 1% of the context window. In Leandro Calado’s test on a 200K model, 14 added skills with 100-character descriptions fit. At 15, one lost its description, and Claude saw only its name.',
  limits: [['100 characters', 14, 204], ['200 characters', 7, 109], ['500 characters', 3, 45]],
  faq: [
    ['How many Claude skills can I install?', 'There is no fixed number. It depends on the model’s context window and on how long your descriptions are. In my test, 14 skills with 100-character descriptions fit on a 200K model and 204 fit on a 1M model.'],
    ['Does a skill without a description still work?', 'Yes, if you call it yourself with /skill-name. Claude can also still pick it by name, but it no longer sees the words that say when to use it.'],
    ['Does this happen in the Claude app too?', 'I only tested Claude Code. The 1% budget is described in the Claude Code documentation, so do not assume the app works the same way.'],
    ['Which descriptions does Claude Code drop first?', 'Its documentation says it starts with the skills you invoke least. My test used fresh folders with no history, so it does not measure that order.'],
  ],
};
