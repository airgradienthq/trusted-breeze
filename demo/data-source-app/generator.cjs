const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const Joi = require('joi');
const yaml = require('js-yaml');

const settings = Joi.object({
  simulation: Joi.object({
    mode: Joi.string().valid('historical', 'realtime').required(),
    locations: Joi.number().integer().positive().required(),
    historyHours: Joi.number().positive().required(),
    intervalSeconds: Joi.number().integer().positive().required(),
    seed: Joi.number().integer().min(0).max(4294967295).required(),
  }).required(),
  anomalies: Joi.object({
    scenario: Joi.string()
      .valid('normal', 'spikes', 'stuck', 'spatial', 'missing', 'mixed')
      .required(),
    rate: Joi.number().min(0).max(1).required(),
  }).required(),
}).required();

function readSettings() {
  const path = join(__dirname, '..', 'config.yml');
  const input = yaml.load(readFileSync(path, 'utf8'), { filename: 'demo/config.yml' });
  const { error, value } = settings.validate(input, { abortEarly: false, convert: false });
  if (error) throw new Error(`Invalid demo/config.yml: ${error.message}`);
  const { mode, locations, historyHours, intervalSeconds, seed } = value.simulation;
  const interval = intervalSeconds * 1000;
  const historyMs = historyHours * 3600000;
  return {
    mode,
    locations,
    interval,
    historyMs,
    steps: Math.ceil(historyMs / interval),
    seed,
    scenario: value.anomalies.scenario,
    rate: value.anomalies.rate,
  };
}

function createGenerator({ seed, locations, steps, interval, historyMs, rate, scenario, mode }) {
  // A seeded sequence keeps values reproducible independently of the start time.
  let state = seed;
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  }

  const events = scenario === 'mixed' ? ['spikes', 'spatial', 'missing'] : [scenario];
  const stuckRate = { stuck: rate, mixed: rate / 4 }[scenario] ?? 0;
  const total = locations * steps;
  const stuckCount = Math.ceil(stuckRate * total);
  const otherRate = stuckRate === 1 ? 0 : (rate - stuckRate) / (1 - stuckRate);

  // Count samples back from the first live batch, including uneven intervals.
  const samplesInLastHours = (hours) => steps - Math.ceil((historyMs - hours * 3600000) / interval);
  const windowSteps = samplesInLastHours(48);
  // Add 12 hours of detectable stuck readings when the simulation can fit them.
  const extendedSteps = samplesInLastHours(60);
  const showHistoryFlags = historyMs >= 60 * 3600000 && rate * total >= extendedSteps;
  const prepareStuck =
    mode === 'realtime' &&
    stuckRate > 0 &&
    historyMs >= 48 * 3600000 &&
    windowSteps >= 24 &&
    rate * total >= windowSteps;

  // Keep location 1 normal before it gets stuck. Use the remaining anomaly
  // budget for the other locations so the default target stays at 5%.
  const historyStuckCount = Math.max(showHistoryFlags ? extendedSteps : windowSteps, stuckCount);
  const available = total - Math.max(steps, historyStuckCount);
  const historyOtherRate = available > 0 ? (rate * total - historyStuckCount) / available : 0;

  function event(location, step) {
    const position = (location - 1) * steps;
    const preparing = prepareStuck && step < steps;
    if (preparing) {
      // Work backwards from the first live batch to make one continuous run.
      if (position + steps - 1 - step < historyStuckCount) return 'stuck';
      if (location === 1) return 'normal';
    } else if (position + (step % steps) < stuckCount) {
      return 'stuck';
    }

    const probability = preparing ? historyOtherRate : otherRate;
    if (scenario === 'normal' || random() >= probability) return 'normal';
    if (events.length === 1) return events[0];
    return events[Math.floor(random() * events.length)];
  }

  return function* readings(step, measuredAt) {
    const dailyCycle = Math.sin((step * interval * 2 * Math.PI) / 86400000);
    for (let location = 1; location <= locations; location++) {
      const label = event(location, step);
      let pm25 = Math.round(18 + dailyCycle * 5 + random() * 6);
      if (label === 'spikes') pm25 = 1000;
      if (label === 'stuck') pm25 = 18;
      if (label === 'spatial') pm25 = 150;
      if (label === 'missing') pm25 = null;
      yield { location, measuredAt, pm25, label };
    }
  };
}

module.exports = { readSettings, createGenerator };
