'use strict';
// What the screen remembers about the open build. Only Build changes these values; the views only read them.
const State = {
  current: null,        // engine reply for the current build
  previous: null,       // the build before the last change (for "See everything that changed")
  history: [],          // earlier XMLs (Undo)
  savedXml: '',         // text of the build as it is in the file
  lostPassives: [],     // passives in the file that the engine did not accept
  lostGems: [],         // gems in the file that the engine dropped (this version does not have them)
  found: null,          // result of the last passive search
  slot: 'Weapon 1',     // selected item slot
  mode: '',             // what is open in the item panel: '', 'swap', 'edit' or 'paste'
  lastChange: '',       // phrase of the last change
  restarting: false,    // engine is being started again
  treeXml: '',          // build whose tree was already asked for
  numberOf: (build, id) => build?.numbers.find(n => n.id === id),
  changed: id => State.previous && Dom.difference(State.numberOf(State.current, id), State.numberOf(State.previous, id)),
  damageOf: e => ({ ...e.skill, decimals: 1 }),
};
