// keys.js - the single keys A, G and ⇧ G, when the tool leaves them to the module

// cfg.keys: A opens the Ask AI window, G the window with the AI service first, ⇧ G saves the place for the AI at once, without the window. The tool changes a letter by its
// name (PageCore.keys.configure({'ai.ask': 'x'})). Without cfg.keys the tool's own keys call ask() and save(), as before
if (cfg.keys) {
  var ownKey = function (k, id, run, label) {
    PageCore.keys.add(k, run, { id: id, label: label, owner: 'yapay-zeka-koprusu-modulu', standalone: !cfg.settings });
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
      ask('send');
    },
    function () {
      return T('Ask {name}', { name: service().name });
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
