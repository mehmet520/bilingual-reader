// read-aloud.js - reading a page aloud (sesli-okuma-modulu skill): the text from a place on, a marked text, one sentence, or whatever the tool gives (a word, a card,
// a question); sentence by sentence, the sentence and the word marked and followed, a player bar at the bottom while it reads; two languages in turn; speed, voice,
// repeat, a pause between sentences, a sleep timer. A page with recorded audio plays the recording (also with the screen locked), every other text the browser's voice
// (Web Speech). Sentences are the page core's (PageCore.sentences), formulas are said in words (read-aloud-math.js). The page's text is never changed: the marks are
// CSS Custom Highlights. Settings rows by the settings module when the page has it. One global: ReadAloud. No network of its own; an online voice sends the text it
// reads to that voice's service. API and behaviour: README.md.
var ReadAloud = (function () {
  'use strict';
  const VERSION = '1.1.1';
  // @part read-aloud/module.js             the page core, the texts, what is never read, small questions about the page
  // @part read-aloud/icons.js              the pictures of the buttons
  function create(cfg) {
    // @part read-aloud/setup.js              options, the settings' values

    // @part read-aloud/blocks.js             the blocks of the page, their sentences and sections
    // @part read-aloud/spoken-text.js        the words said for a place

    // @part read-aloud/state.js              what the topics share and change
    // @part read-aloud/queue.js              which item comes next: steps, repeating, pauses
    // @part read-aloud/counterpart.js        the other language of a sentence

    // @part read-aloud/voices.js             the browser's voices and the one that reads
    // @part read-aloud/kept-choices.js       voice and speed in the browser

    // @part read-aloud/utterance.js          the browser's voice says one item

    // @part read-aloud/recorded-sound.js     the recording's sound: one file a language
    // @part read-aloud/recorded-sentence.js  the recording says one item
    // @part read-aloud/lock-screen.js        title, picture and buttons of the lock screen

    // @part read-aloud/playing.js            play, pause, stop, go

    // @part read-aloud/where-to-start.js     the sentence at the reading line, at a point, the last place
    // @part read-aloud/given-text.js         a marked text, an element, a list

    // @part read-aloud/marks.js              the marks of the sentence, its counterpart, the word
    // @part read-aloud/follow.js             the page follows the reading

    // @part read-aloud/last-place.js         the place reading stopped at
    // @part read-aloud/former-keys.js        what an earlier version kept

    // @part read-aloud/sleep-timer.js        reading pauses after a time

    // @part read-aloud/player-buttons.js     the player and its buttons
    // @part read-aloud/player.js             the player drawn, opened, closed
    // @part read-aloud/progress.js           the place in the section

    // @part read-aloud/speed.js              the speed and its box

    // @part read-aloud/settings-rows.js      the tab Audio
    // @part read-aloud/voice-list.js         the voices in Settings

    // @part read-aloud/click-and-keys.js     a click on a sentence, the keys
    // @part read-aloud/page-button.js        the tool's button and menu entry, Speak Selection

    // @part read-aloud/screen.js             the screen stays on, the page goes and comes back
    // @part read-aloud/refresh.js            the page's text, language or data changed
    // @part read-aloud/api.js                RA
    redraw();
    ALL.push(api);
    return api;
  }
  return { create, all: ALL, TEXT, VOICES, VERSION, version: VERSION };
})();
window.ReadAloud = ReadAloud;
