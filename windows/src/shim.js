// What the browser gives puppet.js and QuickJS does not. The app moves this clock by hand.
let clock = 0, frame = null;
const performance = { now: () => clock };
const requestAnimationFrame = (f) => { frame = f; return 1; };
const cancelAnimationFrame = () => { frame = null; };
const setTimeout = () => 0; // only used to look again after a reaction, and step() looks every second and after each one
