const assert = require("node:assert/strict");
const Physics = require("../physics.js");

function approx(actual, expected, epsilon = 1e-6) {
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} != ${expected}`);
}

const mru = Physics.mru.calculate({ distance: 100, speed: 10 });
assert.equal(mru.ok, true);
approx(mru.totalTime, 10);

assert.equal(Physics.mru.calculate({ distance: 0, speed: 10 }).ok, false);
assert.equal(Physics.mru.calculate({ distance: 100, speed: -1 }).ok, false);

const partida = Physics.mruv.timeToTarget({ s0: 0, v0: 0, a: 2, target: 100 });
assert.equal(partida.reachable, true);
approx(partida.totalTime, 10);
approx(partida.finalVelocity, 20);

const frenagem = Physics.mruv.timeToTarget({ s0: 0, v0: 24, a: -4, target: 120 });
assert.equal(frenagem.reachable, false);
assert.equal(frenagem.stoppedBeforeTarget, true);
approx(frenagem.totalTime, 6);
approx(frenagem.stop.distance, 72);

const mruEquivalent = Physics.mruv.timeToTarget({ s0: 0, v0: 12, a: 0, target: 120 });
assert.equal(mruEquivalent.reachable, true);
assert.equal(mruEquivalent.reason, "mru-equivalent");
approx(mruEquivalent.totalTime, 10);

const reverse = Physics.mruv.timeToTarget({ s0: 120, v0: -15, a: 1.5, target: 0 });
assert.equal(reverse.reachable, false);
assert.equal(reverse.stoppedBeforeTarget, true);
approx(reverse.stop.distance, 75);

const crossing = Physics.mruv.timeToTarget({ s0: 0, v0: -10, a: 4, target: 30, allowReverse: true });
assert.equal(crossing.reachable, true);
assert.ok(crossing.roots.length >= 1);

const state = Physics.mruv.state({ s0: 0, v0: 0, a: 2, target: 100, elapsed: 5 });
approx(state.position, 25);
approx(state.velocity, 10);

const torricelli = Physics.mruv.torricelliVelocitySquared({ v0: 0, a: 2, displacement: 25 });
approx(torricelli, state.velocity * state.velocity);

console.log("physics tests passed");
