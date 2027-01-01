// events.js - the events of the document, its state

function emit(what, info) {
  (hooks[what] || []).slice().forEach((f) => {
    try {
      f(info || { state: api.state(), error: error, waiting: api.waiting() });
    } catch (e) {
      console.error(e);
    }
  });
}
function set(s, e) {
  state = s;
  error = e || '';
  emit('state');
}
