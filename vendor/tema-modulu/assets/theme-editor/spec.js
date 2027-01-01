// spec.js - the roles and pairs of every profile (strict JSON, read by scripts/apply_theme.py too), the targets, the default themes

// The roles and pairs below are read by scripts/apply_theme.py too (between the markers, strict JSON): one source for both.
// Profiles: "study" (page, card, boxes: study page) and "reader" (page, panel --side with group box --code: reading page). "@extra"
// stands for the tool's constraint-only colours (opts.extra, e.g. the reading page's sentence colours); they are measured, never changed.
// opts.extraInk: the colour of text on them when the tool does not set it in the theme's text colour (the reading page's Night and Quiet)
// JSON: scripts/apply_theme.py reads it too
// prettier-ignore
/*SPEC-BEGIN*/
var SPEC = {
  "target": {"text": 7.2, "line": 3, "focus": 4.5, "lang": 7, "sep": 1.08},
  "profiles": {
  "study": {
    "cardMain": "surface",
    "card": ["surface", "step-bg", "sol-bg", "figure-bg", "tint", "short-bg", "ib-bg"],
    "box": ["task-bg", "figure-chrome", "why-bg", "check-bg", "warn-bg", "exam-bg", "exam-head", "exam-quote", "change-bg", "bad-bg", "cM"],
    "semantic": ["check-bg", "warn-bg", "bad-bg", "exam-bg", "exam-head", "exam-quote"],
    "surf": ["paper", "surface", "tint", "step-bg", "short-bg", "sol-bg"],
    "inkOn": ["paper", "surface", "step-bg", "sol-bg", "figure-bg", "tint", "short-bg", "ib-bg", "task-bg", "figure-chrome", "why-bg", "check-bg",
              "warn-bg", "exam-bg", "exam-head", "exam-quote", "change-bg", "bad-bg"],
    "derive": [
      ["muted", [["paper", "text"], ["surface", "text"], ["tint", "text"], ["step-bg", "text"], ["short-bg", "text"], ["sol-bg", "text"], ["exam-bg", "text"], ["ib-bg", "text"]]],
      ["accent", [["paper", "text"], ["surface", "text"], ["tint", "text"], ["step-bg", "text"], ["short-bg", "text"], ["sol-bg", "text"], ["figure-chrome", "text"]]],
      ["task-ink", [["task-bg", "text"]]],
      ["figure-ink", [["figure-chrome", "text"], ["figure-bg", "text"]]],
      ["why-ink", [["why-bg", "text"]]],
      ["ok", [["check-bg", "text"], ["surface", "text"]]],
      ["warn", [["warn-bg", "text"], ["surface", "text"]]],
      ["bad", [["bad-bg", "text"], ["surface", "text"]]],
      ["change-ink", [["change-bg", "text"]]],
      ["exam-accent", [["exam-bg", "text"], ["exam-head", "text"], ["exam-quote", "text"], ["surface", "text"]]],
      ["exam-muted", [["exam-bg", "text"], ["exam-quote", "text"]]],
      ["ibname", [["ib-bg", "text"]]],
      ["cE", [["surface", "text"], ["paper", "text"], ["step-bg", "text"], ["tint", "text"], ["sol-bg", "text"], ["figure-bg", "text"], ["figure-chrome", "line"]]],
      ["cD", [["surface", "text"], ["paper", "text"], ["step-bg", "text"], ["tint", "text"], ["sol-bg", "text"], ["figure-bg", "text"]]],
      ["cF", [["surface", "text"], ["paper", "text"], ["step-bg", "text"], ["tint", "text"], ["sol-bg", "text"], ["figure-bg", "text"], ["figure-chrome", "line"]]],
      ["cB", [["surface", "text"], ["paper", "text"], ["step-bg", "text"], ["tint", "text"], ["sol-bg", "text"], ["figure-bg", "text"], ["figure-chrome", "line"]]],
      ["cMl", [["surface", "text"], ["paper", "text"], ["step-bg", "text"], ["tint", "text"], ["sol-bg", "text"], ["figure-bg", "text"], ["figure-chrome", "line"]]],
      ["cN", [["surface", "text"], ["paper", "text"], ["step-bg", "text"], ["tint", "text"], ["sol-bg", "text"], ["figure-bg", "text"]]],
      ["cG", [["surface", "text"], ["paper", "text"], ["step-bg", "text"], ["tint", "text"], ["sol-bg", "text"], ["figure-bg", "text"], ["figure-chrome", "line"]]],
      ["rule", [["surface", "line"], ["paper", "line"]]],
      ["task-rule", [["task-bg", "line"]]],
      ["figure-rule", [["figure-chrome", "line"], ["figure-bg", "line"]]],
      ["focus", [["paper", "focus"], ["surface", "focus"], ["task-bg", "focus"], ["figure-chrome", "focus"], ["why-bg", "focus"], ["check-bg", "focus"],
                 ["warn-bg", "focus"], ["exam-bg", "focus"], ["exam-head", "focus"], ["exam-quote", "focus"], ["change-bg", "focus"], ["bad-bg", "focus"]]],
      ["nav-fill", [["surface", "line"], ["paper", "line"]]],
      ["nav-ink", [["nav-fill", "text"]]]
    ],
    "copies": [["sol-rule", "ink"]],
    "extra": [["sol-rule", "sol-bg", "line"]],
    "separate": [["warn-bg", "paper"], ["warn-bg", "surface"], ["check-bg", "paper"], ["check-bg", "surface"], ["why-bg", "paper"], ["why-bg", "surface"],
                 ["exam-bg", "paper"], ["exam-bg", "surface"], ["short-bg", "paper"], ["short-bg", "surface"]]
  },
  "reader": {
    "cardMain": "side",
    "card": ["side", "code"],
    "box": [],
    "semantic": [],
    "surf": ["paper", "side"],
    "inkOn": ["paper", "side", "code", "@extra"],
    "derive": [
      ["muted", [["paper", "text"], ["side", "text"], ["code", "text"]]],
      ["accent", [["paper", "text"], ["side", "text"]]],
      ["link", [["paper", "text"], ["side", "text"], ["code", "text"]]],
      ["ibname", [["paper", "text"], ["side", "text"]]],
      ["err", [["paper", "text"], ["side", "text"]]],
      ["g-en", [["paper", "text"], ["side", "text"], ["@extra", "lang"]]],
      ["g-de", [["paper", "text"], ["side", "text"], ["@extra", "lang"]]],
      ["g-tr", [["paper", "text"], ["side", "text"], ["@extra", "lang"]]],
      ["g-es", [["paper", "text"], ["side", "text"], ["@extra", "lang"]]],
      ["g-nl", [["paper", "text"], ["side", "text"], ["@extra", "lang"]]],
      ["g-ar", [["paper", "text"], ["side", "text"], ["@extra", "lang"]]],
      ["line", [["paper", "line"]]],
      ["outline", [["code", "focus"], ["side", "focus"], ["paper", "focus"]]]
    ],
    "copies": [],
    "extra": []
  }
  }
};
/*SPEC-END*/
// lang: the reading page's language colours on its sentence colours, 7:1 as that tool measures them (language_colors.py);
// shown with the text pairs. sep: a meaning box (warning, correct, why, exam, short) stands apart from the page and the card,
// 1.08:1 (profile "separate"); shown with the line pairs
// sep has its own row: a box's tone against the page (1.08:1) is no border (shown under "Lines, borders" it read "at least 1.0:1"; Claude L12)
var T = SPEC.target,
  GROUP = { text: 'text', lang: 'text', line: 'line', focus: 'focus', sep: 'sep' };
// default themes of the shared set: light Ivory, dark Night
var DEFAULTS = { light: 'ivory', dark: 'night' };
