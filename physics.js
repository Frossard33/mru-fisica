(function exposePhysics(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.KinematicsPhysics = api;
})(typeof globalThis !== "undefined" ? globalThis : window, function createPhysics() {
  const EPS = 1e-9;

  function finite(value) {
    return Number.isFinite(Number(value));
  }

  function toNumber(value) {
    return Number(value);
  }

  function round(value, digits = 6) {
    const factor = 10 ** digits;
    return Math.round((value + Number.EPSILON) * factor) / factor;
  }

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function solveQuadratic(a, b, c) {
    if (Math.abs(a) < EPS) {
      if (Math.abs(b) < EPS) {
        return [];
      }
      return [-c / b];
    }

    const discriminant = b * b - 4 * a * c;
    if (discriminant < -EPS) {
      return [];
    }

    if (Math.abs(discriminant) <= EPS) {
      return [-b / (2 * a)];
    }

    const sqrt = Math.sqrt(discriminant);
    return [(-b - sqrt) / (2 * a), (-b + sqrt) / (2 * a)];
  }

  function mruCalculate(input) {
    const distance = toNumber(input.distance);
    const speed = toNumber(input.speed);
    if (!finite(distance) || !finite(speed) || distance <= 0 || speed <= 0) {
      return {
        ok: false,
        message: "Informe valores maiores que zero para distância e velocidade."
      };
    }

    return {
      ok: true,
      distance,
      speed,
      totalTime: distance / speed
    };
  }

  function mruState(input) {
    const calc = mruCalculate(input);
    if (!calc.ok) {
      return calc;
    }

    const elapsed = clamp(toNumber(input.elapsed || 0), 0, calc.totalTime);
    const progress = calc.totalTime <= EPS ? 1 : clamp(elapsed / calc.totalTime, 0, 1);
    return {
      ok: true,
      elapsed,
      position: calc.distance * progress,
      velocity: calc.speed,
      acceleration: 0,
      progress,
      totalTime: calc.totalTime
    };
  }

  function mruvTimeToStop(input) {
    const v0 = toNumber(input.v0);
    const a = toNumber(input.a);
    if (!finite(v0) || !finite(a) || Math.abs(a) < EPS || v0 * a >= 0) {
      return null;
    }

    const time = -v0 / a;
    if (time < -EPS) {
      return null;
    }

    const displacement = v0 * time + 0.5 * a * time * time;
    return {
      time: Math.max(0, time),
      displacement,
      distance: Math.abs(displacement)
    };
  }

  function mruvTimeToTarget(input) {
    const s0 = toNumber(input.s0);
    const v0 = toNumber(input.v0);
    const a = toNumber(input.a);
    const target = toNumber(input.target);
    const allowReverse = Boolean(input.allowReverse);

    if (![s0, v0, a, target].every(finite)) {
      return {
        ok: false,
        reachable: false,
        message: "Informe valores numéricos válidos."
      };
    }

    const delta = target - s0;
    if (Math.abs(delta) < EPS) {
      return {
        ok: true,
        reachable: true,
        totalTime: 0,
        finalVelocity: v0,
        reason: "already-at-target",
        roots: [0],
        stop: mruvTimeToStop({ v0, a })
      };
    }

    const direction = Math.sign(delta);
    const stop = mruvTimeToStop({ v0, a });

    if (!allowReverse && stop && v0 * direction > EPS && a * direction < -EPS) {
      const stopBeforeTarget = Math.abs(stop.displacement) + EPS < Math.abs(delta);
      if (stopBeforeTarget) {
        return {
          ok: true,
          reachable: false,
          stoppedBeforeTarget: true,
          totalTime: stop.time,
          finalVelocity: 0,
          stop,
          stopPosition: s0 + stop.displacement,
          message: "O carro parou antes de chegar ao ponto B."
        };
      }
    }

    if (Math.abs(a) < EPS) {
      if (Math.abs(v0) < EPS || v0 * direction <= EPS) {
        return {
          ok: true,
          reachable: false,
          totalTime: 0,
          finalVelocity: v0,
          stop,
          message: "Com estes valores, o carro não atinge o ponto B."
        };
      }

      const totalTime = delta / v0;
      return {
        ok: true,
        reachable: totalTime >= -EPS,
        totalTime: Math.max(0, totalTime),
        finalVelocity: v0,
        reason: "mru-equivalent",
        roots: [totalTime],
        stop
      };
    }

    const roots = solveQuadratic(0.5 * a, v0, -delta).filter((time) => time >= -EPS);
    const positiveRoots = roots.map((time) => Math.max(0, time)).sort((left, right) => left - right);

    if (positiveRoots.length === 0) {
      return {
        ok: true,
        reachable: false,
        totalTime: stop ? stop.time : 0,
        finalVelocity: stop ? 0 : v0,
        stop,
        message: "Com estes valores, o carro não atinge o ponto B."
      };
    }

    const totalTime = positiveRoots[0];
    if (!allowReverse && stop && stop.time + EPS < totalTime && v0 * direction > EPS && a * direction < -EPS) {
      return {
        ok: true,
        reachable: false,
        stoppedBeforeTarget: true,
        totalTime: stop.time,
        finalVelocity: 0,
        stop,
        stopPosition: s0 + stop.displacement,
        message: "O carro parou antes de chegar ao ponto B."
      };
    }

    return {
      ok: true,
      reachable: true,
      totalTime,
      finalVelocity: v0 + a * totalTime,
      reason: "target",
      roots: positiveRoots,
      stop
    };
  }

  function mruvState(input) {
    const timing = mruvTimeToTarget(input);
    if (!timing.ok) {
      return timing;
    }

    const s0 = toNumber(input.s0);
    const v0 = toNumber(input.v0);
    const a = toNumber(input.a);
    const target = toNumber(input.target);
    const totalTime = Math.max(0, timing.totalTime || 0);
    const elapsed = clamp(toNumber(input.elapsed || 0), 0, totalTime);
    const position = s0 + v0 * elapsed + 0.5 * a * elapsed * elapsed;
    const velocity = Math.abs(timing.finalVelocity) < EPS && elapsed >= totalTime - EPS ? 0 : v0 + a * elapsed;
    const delta = target - s0;
    const progress = Math.abs(delta) < EPS ? 1 : clamp((position - s0) / delta, 0, 1);

    return {
      ok: true,
      reachable: timing.reachable,
      stoppedBeforeTarget: Boolean(timing.stoppedBeforeTarget),
      elapsed,
      totalTime,
      position,
      velocity,
      acceleration: a,
      finalVelocity: timing.finalVelocity,
      progress,
      stop: timing.stop,
      stopPosition: timing.stopPosition,
      reason: timing.reason,
      message: timing.message || ""
    };
  }

  function torricelliVelocitySquared(input) {
    const v0 = toNumber(input.v0);
    const a = toNumber(input.a);
    const displacement = toNumber(input.displacement);
    if (![v0, a, displacement].every(finite)) {
      return NaN;
    }
    return v0 * v0 + 2 * a * displacement;
  }

  return {
    EPS,
    clamp,
    round,
    solveQuadratic,
    mru: {
      calculate: mruCalculate,
      state: mruState
    },
    mruv: {
      state: mruvState,
      timeToTarget: mruvTimeToTarget,
      timeToStop: mruvTimeToStop,
      torricelliVelocitySquared
    }
  };
});
