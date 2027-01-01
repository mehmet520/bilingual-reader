// keys.js - the single keys A, G and ⇧ G, when the tool leaves them to the module

// cfg.keys: A opens the Ask AI window, to write a question; G takes the marked text or the place being read to the AI service with the ready question, without
// the window (opened the first time, copied for the open tab after that; the reader presses Enter there); ⇧ G saves it for the AI, without the window too. The tool changes a letter by its
// name (PageCore.keys.configure({'ai.ask': 'x'})). Without cfg.keys the tool's own keys call ask(), send() and save()
if (cfg.keys) {
  var ownKey = function (k, id, run, label, tip) {
    PageCore.keys.add(k, run, {
      id: id,
      label: label,
      tip: tip,
      owner: 'yapay-zeka-koprusu-modulu',
      standalone: !cfg.settings,
    });
  };
  ownKey(
    'a',
    'ai.ask',
    function () {
      ask('save');
    },
    function () {
      return T('Ask AI');
    }
  );
  ownKey(
    'g',
    'ai.send',
    function () {
      B.send(captured(), '', '', '', { wait: true });
    },
    function () {
      return T('Send to {name}', { name: service().name });
    },
    function () {
      return T(
        'Opens {name} with the marked text or the place you are reading; an open tab gets it from the clipboard. You press Enter there.',
        { name: service().name }
      );
    }
  );
  ownKey(
    'G',
    'ai.save',
    function () {
      B.save(captured());
    },
    function () {
      return T('Save for the AI');
    }
  );
}
