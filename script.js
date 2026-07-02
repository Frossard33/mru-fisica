(function initApp() {
  const Physics = window.KinematicsPhysics;
  const page = document.body.dataset.page;

  if (!Physics || page === "home") {
    return;
  }

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const format = (value, digits = 1) => {
    if (!Number.isFinite(Number(value))) {
      return "—";
    }
    return Number(value).toFixed(digits);
  };

  const smartFormat = (value, digits = 1) => {
    if (!Number.isFinite(Number(value))) {
      return "—";
    }
    const number = Number(value);
    return Number.isInteger(number) ? String(number) : number.toFixed(digits);
  };

  const state = {
    status: "idle",
    elapsed: 0,
    lastFrame: 0,
    frameId: null,
    speedFactor: 1,
    charts: {}
  };

  const form = $("[data-sim-form]");
  const feedback = $("[data-feedback]");
  const statusBadge = $("[data-status]");
  const lane = $("[data-lane]");
  const car = $("[data-car]");
  const progressLine = $("[data-progress-line]");
  const buttons = {
    start: $('[data-action="start"]'),
    pause: $('[data-action="pause"]'),
    resume: $('[data-action="resume"]'),
    reset: $('[data-action="reset"]')
  };

  function fields() {
    const values = {};
    $$('[data-kind="number"]').forEach((input) => {
      values[input.dataset.field] = Number(input.value);
    });
    return values;
  }

  function setField(name, value) {
    $$(`[data-field="${name}"]`).forEach((input) => {
      input.value = value;
    });
  }

  function syncPairedInput(input) {
    const value = input.value;
    $$(`[data-field="${input.dataset.field}"]`).forEach((peer) => {
      if (peer !== input) {
        peer.value = value;
      }
    });
  }

  function updateUrl() {
    const params = new URLSearchParams();
    Object.entries(fields()).forEach(([key, value]) => {
      params.set(key, String(value));
    });
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}?${query}`);
  }

  function loadFromUrl() {
    const params = new URLSearchParams(window.location.search);
    params.forEach((value, key) => {
      if ($(`[data-field="${key}"]`)) {
        setField(key, value);
      }
    });
  }

  function setStatus(label, className) {
    statusBadge.textContent = label;
    statusBadge.className = `status-badge ${className || ""}`.trim();
  }

  function setFeedback(message) {
    feedback.textContent = message || "";
  }

  function calc() {
    return page === "mru"
      ? Physics.mru.calculate(fields())
      : Physics.mruv.timeToTarget(fields());
  }

  function canRun(timing) {
    return page === "mru"
      ? Boolean(timing.ok)
      : Boolean(timing.ok && (timing.reachable || timing.stoppedBeforeTarget));
  }

  function current() {
    return page === "mru"
      ? Physics.mru.state({ ...fields(), elapsed: state.elapsed })
      : Physics.mruv.state({ ...fields(), elapsed: state.elapsed });
  }

  function maxCarPosition() {
    return Math.max(0, lane.clientWidth - car.clientWidth);
  }

  function renderTrack(progress) {
    const safeProgress = Physics.clamp(progress || 0, 0, 1);
    car.style.transform = `translateX(${safeProgress * maxCarPosition()}px)`;
    progressLine.style.width = `${safeProgress * 100}%`;
  }

  function updateButtons(valid) {
    buttons.start.disabled = !valid || state.status === "running";
    buttons.pause.disabled = !valid || state.status !== "running";
    buttons.resume.disabled = !valid || state.status !== "paused";
    buttons.reset.disabled = !valid && state.status === "idle";
  }

  function stopFrame() {
    if (state.frameId !== null) {
      cancelAnimationFrame(state.frameId);
      state.frameId = null;
    }
  }

  function celebrate(type) {
    car.classList.remove("arrived");
    void car.offsetWidth;
    car.classList.add("arrived");

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    const colors = type === "warning"
      ? ["#d9822b", "#ffd166", "#c0392b"]
      : ["#0b74c7", "#16a085", "#8ee8d0"];

    for (let index = 0; index < 18; index += 1) {
      const piece = document.createElement("span");
      piece.className = "confetti";
      piece.style.left = `${48 + (Math.random() * 32 - 16)}vw`;
      piece.style.top = `${18 + Math.random() * 10}vh`;
      piece.style.background = colors[index % colors.length];
      piece.style.animationDelay = `${index * 16}ms`;
      document.body.appendChild(piece);
      window.setTimeout(() => piece.remove(), 1100);
    }
  }

  function makeSamples(count, totalTime, mapper) {
    const safeTotal = Math.max(totalTime || 0, 0.001);
    return Array.from({ length: count }, (_, index) => {
      const t = (safeTotal * index) / (count - 1);
      return { t, y: mapper(t) };
    });
  }

  class CanvasChart {
    constructor(canvas, tooltip) {
      this.canvas = canvas;
      this.tooltip = tooltip;
      this.config = null;
      this.lastPointer = null;
      this.canvas.addEventListener("pointermove", (event) => this.showTooltip(event));
      this.canvas.addEventListener("pointerdown", (event) => this.showTooltip(event));
      this.canvas.addEventListener("pointerleave", () => {
        this.lastPointer = null;
        this.tooltip.classList.remove("visible");
      });
    }

    set(config) {
      this.config = config;
      this.draw();
    }

    resize() {
      if (this.config) {
        this.draw();
      }
    }

    bounds() {
      const data = this.config.data;
      const yValues = data.map((point) => point.y).filter(Number.isFinite);
      const xMax = Math.max(...data.map((point) => point.t), 1);
      let minY = Math.min(...yValues, 0);
      let maxY = Math.max(...yValues, 0);

      if (Math.abs(maxY - minY) < 0.001) {
        maxY += 1;
        minY -= 1;
      }

      const pad = (maxY - minY) * 0.12;
      return { minY: minY - pad, maxY: maxY + pad, xMax };
    }

    draw() {
      const { canvas } = this;
      const ctx = canvas.getContext("2d");
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const width = rect.width;
      const height = rect.height;
      const padding = { top: 18, right: 18, bottom: 38, left: 48 };
      const plotWidth = width - padding.left - padding.right;
      const plotHeight = height - padding.top - padding.bottom;
      const bounds = this.bounds();
      const toX = (t) => padding.left + (t / bounds.xMax) * plotWidth;
      const toY = (y) => padding.top + (1 - (y - bounds.minY) / (bounds.maxY - bounds.minY)) * plotHeight;

      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = "#d7e3ec";
      ctx.lineWidth = 1;
      ctx.font = "12px Segoe UI, Arial";
      ctx.fillStyle = "#607080";
      ctx.textAlign = "right";

      for (let i = 0; i <= 4; i += 1) {
        const x = padding.left + (plotWidth * i) / 4;
        const y = padding.top + (plotHeight * i) / 4;
        ctx.beginPath();
        ctx.moveTo(x, padding.top);
        ctx.lineTo(x, padding.top + plotHeight);
        ctx.moveTo(padding.left, y);
        ctx.lineTo(padding.left + plotWidth, y);
        ctx.stroke();

        const yValue = bounds.maxY - ((bounds.maxY - bounds.minY) * i) / 4;
        ctx.fillText(format(yValue, 1), padding.left - 8, y + 4);
      }

      ctx.strokeStyle = "#17212b";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(padding.left, padding.top);
      ctx.lineTo(padding.left, padding.top + plotHeight);
      ctx.lineTo(padding.left + plotWidth, padding.top + plotHeight);
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillText("tempo (s)", padding.left + plotWidth / 2, height - 10);
      ctx.save();
      ctx.translate(14, padding.top + plotHeight / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(this.config.yLabel, 0, 0);
      ctx.restore();

      ctx.strokeStyle = this.config.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      this.config.data.forEach((point, index) => {
        const x = toX(point.t);
        const y = toY(point.y);
        if (index === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      });
      ctx.stroke();

      const marker = this.config.marker;
      if (marker) {
        const x = toX(marker.t);
        const y = toY(marker.y);
        ctx.fillStyle = this.config.markerColor || "#17212b";
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 3;
        ctx.stroke();
      }
    }

    showTooltip(event) {
      if (!this.config) {
        return;
      }
      const rect = this.canvas.getBoundingClientRect();
      const x = Physics.clamp(event.clientX - rect.left, 48, rect.width - 18);
      const bounds = this.bounds();
      const t = ((x - 48) / (rect.width - 66)) * bounds.xMax;
      let nearest = this.config.data[0];
      this.config.data.forEach((point) => {
        if (Math.abs(point.t - t) < Math.abs(nearest.t - t)) {
          nearest = point;
        }
      });

      this.tooltip.textContent = `t = ${format(nearest.t, 2)} s • ${this.config.yLabel} = ${format(nearest.y, 2)}`;
      this.tooltip.style.left = `${Math.min(rect.width - 230, Math.max(10, event.clientX - rect.left + 12))}px`;
      this.tooltip.style.top = `${Math.max(8, event.clientY - rect.top - 12)}px`;
      this.tooltip.classList.add("visible");
    }
  }

  function initCharts() {
    $$("canvas[data-chart]").forEach((canvas) => {
      const key = canvas.dataset.chart;
      state.charts[key] = new CanvasChart(canvas, $(`[data-tooltip="${key}"]`));
    });
  }

  function renderMru() {
    const values = fields();
    const result = current();
    const valid = result.ok;

    setFeedback(valid ? "" : result.message);
    updateButtons(valid);

    if (!valid) {
      return;
    }

    $('[data-output="distance"]').textContent = smartFormat(values.distance);
    $('[data-output="speed"]').textContent = smartFormat(values.speed);
    $('[data-output="totalTime"]').textContent = format(result.totalTime);
    $('[data-output="elapsedTime"]').textContent = format(result.elapsed);
    $('[data-output="progress"]').textContent = format(result.progress * 100, 0);
    $('[data-output="ruler"]').textContent = smartFormat(values.distance);
    $('[data-output="formula"]').textContent = `${smartFormat(values.speed)} = ${smartFormat(values.distance)} / ${format(result.totalTime)}`;

    renderTrack(result.progress);

    const samples = makeSamples(90, result.totalTime, (t) => values.speed * t);
    state.charts["mru-position"].set({
      data: samples,
      marker: { t: result.elapsed, y: result.position },
      yLabel: "posição (m)",
      color: "#0b74c7",
      markerColor: "#16a085"
    });
    state.charts["mru-velocity"].set({
      data: makeSamples(90, result.totalTime, () => values.speed),
      marker: { t: result.elapsed, y: result.velocity },
      yLabel: "velocidade (m/s)",
      color: "#16a085",
      markerColor: "#0b74c7"
    });
  }

  function renderMruv() {
    const values = fields();
    const result = current();
    const timing = calc();
    const valid = result.ok;

    setFeedback(valid ? (result.message || "") : result.message);
    updateButtons(valid && (timing.reachable || timing.stoppedBeforeTarget));

    if (!valid) {
      return;
    }

    const mode = $('[data-output="motionMode"]');
    document.body.classList.toggle("braking", values.a < 0);
    mode.classList.toggle("warning", values.a < 0 || result.stoppedBeforeTarget);

    if (Math.abs(values.a) < Physics.EPS) {
      mode.textContent = "Aceleração zero: este caso se comporta como MRU.";
    } else if (values.a > 0) {
      mode.textContent = "Aceleração positiva: o carro ganha velocidade no sentido positivo.";
    } else {
      mode.textContent = "Aceleração negativa: o carro freia ou acelera no sentido negativo.";
    }

    $('[data-output="position"]').textContent = format(result.position);
    $('[data-output="velocity"]').textContent = format(result.velocity);
    $('[data-output="acceleration"]').textContent = format(values.a);
    $('[data-output="finalVelocity"]').textContent = format(result.finalVelocity);
    $('[data-output="totalTime"]').textContent = format(result.totalTime);
    $('[data-output="progress"]').textContent = format(result.progress * 100, 0);
    $('[data-output="startLabel"]').textContent = smartFormat(values.s0);
    $('[data-output="targetLabel"]').textContent = smartFormat(values.target);

    if (timing.stop) {
      $('[data-output="stopTime"]').textContent = `${format(timing.stop.time)} s`;
      $('[data-output="stopDistance"]').textContent = `${format(timing.stop.distance)} m`;
    } else {
      $('[data-output="stopTime"]').textContent = "—";
      $('[data-output="stopDistance"]').textContent = "—";
    }

    const delta = result.position - values.s0;
    $('[data-output="velocityFormula"]').textContent = `v = ${format(values.v0)} + ${format(values.a)}·${format(result.elapsed)} = ${format(result.velocity)} m/s`;
    $('[data-output="positionFormula"]').textContent = `s = ${format(values.s0)} + ${format(values.v0)}·${format(result.elapsed)} + (${format(values.a)}·${format(result.elapsed)}²)/2 = ${format(result.position)} m`;
    $('[data-output="torricelliFormula"]').textContent = `${format(result.velocity)}² ≈ ${format(values.v0)}² + 2·${format(values.a)}·${format(delta)}`;

    renderTrack(result.progress);

    const total = Math.max(result.totalTime, 0.001);
    state.charts["mruv-position"].set({
      data: makeSamples(110, total, (t) => values.s0 + values.v0 * t + 0.5 * values.a * t * t),
      marker: { t: result.elapsed, y: result.position },
      yLabel: "posição (m)",
      color: "#0b74c7",
      markerColor: values.a < 0 ? "#d9822b" : "#16a085"
    });
    state.charts["mruv-velocity"].set({
      data: makeSamples(110, total, (t) => values.v0 + values.a * t),
      marker: { t: result.elapsed, y: result.velocity },
      yLabel: "velocidade (m/s)",
      color: values.a < 0 ? "#d9822b" : "#16a085",
      markerColor: "#0b74c7"
    });
    state.charts["mruv-acceleration"].set({
      data: makeSamples(80, total, () => values.a),
      marker: { t: result.elapsed, y: values.a },
      yLabel: "aceleração (m/s²)",
      color: values.a < 0 ? "#d9822b" : "#16a085",
      markerColor: "#17212b"
    });
  }

  function render() {
    const timing = calc();
    if (!timing.ok) {
      setStatus("Valores inválidos", "blocked");
      setFeedback(timing.message);
      updateButtons(false);
      return;
    }

    if (page === "mru") {
      renderMru();
    } else {
      renderMruv();
    }

    if (state.status === "running") {
      setStatus("Rodando", "running");
    } else if (state.status === "paused") {
      setStatus("Pausado", "paused");
    } else if (state.status === "finished") {
      setStatus(timing.stoppedBeforeTarget ? "Parou antes de B" : "Finalizado", timing.stoppedBeforeTarget ? "blocked" : "finished");
    } else {
      setStatus("Pronto", "");
    }
  }

  function finish() {
    stopFrame();
    const timing = calc();
    state.elapsed = Math.max(0, timing.totalTime || 0);
    state.status = "finished";
    render();
    celebrate(timing.stoppedBeforeTarget ? "warning" : "success");
  }

  function frame(timestamp) {
    if (state.status !== "running") {
      return;
    }

    if (!state.lastFrame) {
      state.lastFrame = timestamp;
    }

    const delta = ((timestamp - state.lastFrame) / 1000) * state.speedFactor;
    state.lastFrame = timestamp;
    const timing = calc();
    const total = Math.max(0, timing.totalTime || 0);
    state.elapsed = Physics.clamp(state.elapsed + delta, 0, total);
    render();

    if (state.elapsed >= total - Physics.EPS) {
      finish();
      return;
    }

    state.frameId = requestAnimationFrame(frame);
  }

  function start() {
    const timing = calc();
    if (!canRun(timing) || state.status === "running") {
      render();
      return;
    }

    state.elapsed = 0;
    state.status = "running";
    state.lastFrame = 0;
    stopFrame();
    render();
    state.frameId = requestAnimationFrame(frame);
  }

  function pause() {
    if (state.status !== "running") {
      return;
    }
    stopFrame();
    state.status = "paused";
    render();
  }

  function resume() {
    const timing = calc();
    if (state.status !== "paused" || !canRun(timing)) {
      return;
    }
    state.status = "running";
    state.lastFrame = 0;
    render();
    state.frameId = requestAnimationFrame(frame);
  }

  function reset() {
    stopFrame();
    state.elapsed = 0;
    state.status = "idle";
    state.lastFrame = 0;
    render();
  }

  function wireEvents() {
    form.addEventListener("input", (event) => {
      if (!event.target.matches("[data-field]")) {
        return;
      }
      syncPairedInput(event.target);
      reset();
      updateUrl();
    });

    $$("[data-preset]").forEach((button) => {
      button.addEventListener("click", () => {
        $$("[data-preset]").forEach((item) => item.classList.remove("active"));
        button.classList.add("active");
        Object.entries(button.dataset).forEach(([key, value]) => {
          if (!["preset"].includes(key) && $(`[data-field="${key}"]`)) {
            setField(key, value);
          }
        });
        reset();
        updateUrl();
      });
    });

    $$("[data-speed-factor]").forEach((button) => {
      button.addEventListener("click", () => {
        $$("[data-speed-factor]").forEach((item) => item.classList.remove("active"));
        button.classList.add("active");
        state.speedFactor = Number(button.dataset.speedFactor);
      });
    });

    buttons.start.addEventListener("click", start);
    buttons.pause.addEventListener("click", pause);
    buttons.resume.addEventListener("click", resume);
    buttons.reset.addEventListener("click", reset);

    document.addEventListener("keydown", (event) => {
      const target = event.target;
      const typing = target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
      if (event.code !== "Space" || typing) {
        return;
      }
      event.preventDefault();
      if (state.status === "running") {
        pause();
      } else if (state.status === "paused") {
        resume();
      } else {
        start();
      }
    });

    const fullscreenButton = $("[data-fullscreen]");
    fullscreenButton.addEventListener("click", async () => {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        fullscreenButton.textContent = "Sair do modo projetor";
      } else {
        await document.exitFullscreen();
        fullscreenButton.textContent = "Modo projetor";
      }
    });

    window.addEventListener("resize", () => {
      Object.values(state.charts).forEach((chart) => chart.resize());
      renderTrack(current().progress || 0);
    });
  }

  loadFromUrl();
  initCharts();
  wireEvents();
  render();
  updateUrl();
})();
