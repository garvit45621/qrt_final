import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MODEL_PATH = path.join(__dirname, '..', 'models', 'scream_detector.json');
const PERSONAL_MODEL_PATH = path.join(__dirname, '..', 'models', 'personal_voice_model.json');

let cachedModel = null;
let cachedPersonalModel = null;

export function loadScreamModel() {
  if (cachedModel) return cachedModel;
  if (!fs.existsSync(MODEL_PATH)) return null;
  cachedModel = JSON.parse(fs.readFileSync(MODEL_PATH, 'utf8'));
  return cachedModel;
}

export function loadPersonalVoiceModel(reload = false) {
  if (cachedPersonalModel && !reload) return cachedPersonalModel;
  if (!fs.existsSync(PERSONAL_MODEL_PATH)) return null;
  cachedPersonalModel = JSON.parse(fs.readFileSync(PERSONAL_MODEL_PATH, 'utf8'));
  return cachedPersonalModel;
}

/** In-place Cooley-Tukey radix-2 FFT for N = 512. */
function fftReal512(realInput) {
  const N = 512;
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = realInput[i];

  // Bit-reversal permutation
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tmp = re[i];
      re[i] = re[j];
      re[j] = tmp;
    }
  }

  for (let len = 2; len <= N; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    for (let i = 0; i < N; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < len >> 1; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + (len >> 1)] * wRe - im[i + j + (len >> 1)] * wIm;
        const vIm = re[i + j + (len >> 1)] * wIm + im[i + j + (len >> 1)] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + (len >> 1)] = uRe - vRe;
        im[i + j + (len >> 1)] = uIm - vIm;
        const nextRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nextRe;
      }
    }
  }

  const mags = new Float64Array(N / 2 + 1);
  for (let k = 0; k <= N / 2; k++) {
    mags[k] = Math.hypot(re[k], im[k]) + 1e-8;
  }
  return mags;
}

/** Parse a WAV (or M4A via macOS afconvert) buffer into mono float32 resampled to 16kHz. */
export function decodeWavToMono16k(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 44) return null;
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
    const tmpIn = path.join(os.tmpdir(), `suraksha-audio-${Date.now()}.m4a`);
    const tmpOut = path.join(os.tmpdir(), `suraksha-audio-${Date.now()}.wav`);
    try {
      fs.writeFileSync(tmpIn, buffer);
      execFileSync('/usr/bin/afconvert', ['-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', tmpIn, tmpOut], { timeout: 5000 });
      const wavBuf = fs.readFileSync(tmpOut);
      return decodeWavToMono16k(wavBuf);
    } catch {
      return null;
    } finally {
      try { fs.unlinkSync(tmpIn); } catch {}
      try { fs.unlinkSync(tmpOut); } catch {}
    }
  }

  let offset = 12;
  let audioFormat = 1;
  let numChannels = 1;
  let sampleRate = 16000;
  let bitsPerSample = 16;
  let dataStart = -1;
  let dataSize = 0;

  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString('ascii', offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    if (chunkId === 'fmt ') {
      audioFormat = buffer.readUInt16LE(offset + 8);
      numChannels = buffer.readUInt16LE(offset + 10);
      sampleRate = buffer.readUInt32LE(offset + 12);
      bitsPerSample = buffer.readUInt16LE(offset + 22);
    } else if (chunkId === 'data') {
      dataStart = offset + 8;
      dataSize = Math.min(chunkSize, buffer.length - dataStart);
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  if (dataStart < 0 || dataSize <= 0) return null;
  const bytesPerSample = bitsPerSample / 8;
  const frameCount = Math.floor(dataSize / (bytesPerSample * numChannels));
  if (frameCount < 512) return null;

  const mono = new Float32Array(frameCount);
  for (let i = 0; i < frameCount; i++) {
    let sum = 0;
    for (let ch = 0; ch < numChannels; ch++) {
      const pos = dataStart + (i * numChannels + ch) * bytesPerSample;
      if (audioFormat === 3 && bitsPerSample === 32) {
        sum += buffer.readFloatLE(pos);
      } else if (bitsPerSample === 16) {
        sum += buffer.readInt16LE(pos) / 32767.0;
      } else if (bitsPerSample === 32) {
        sum += buffer.readInt32LE(pos) / 2147483647.0;
      } else if (bitsPerSample === 8) {
        sum += (buffer.readUInt8(pos) - 128) / 128.0;
      }
    }
    mono[i] = sum / numChannels;
  }

  if (sampleRate === 16000) return mono;
  const step = sampleRate / 16000;
  const outLen = Math.floor(frameCount / step);
  const resampled = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const srcIdx = i * step;
    const i0 = Math.floor(srcIdx);
    const i1 = Math.min(i0 + 1, frameCount - 1);
    const frac = srcIdx - i0;
    resampled[i] = mono[i0] * (1 - frac) + mono[i1] * frac;
  }
  return resampled;
}

function extractFeatures(audio, model) {
  const N = model.frame_len || 512;
  const hop = model.hop_len || 256;
  const numBands = model.num_bands || 20;
  const sr = model.sample_rate || 16000;

  const numFrames = 1 + Math.floor((audio.length - N) / hop);
  const starts = [];
  if (numFrames > 120) {
    for (let i = 0; i < 120; i++) {
      starts.push(Math.floor((i * (audio.length - N)) / 119));
    }
  } else {
    for (let s = 0; s <= audio.length - N; s += hop) starts.push(s);
  }

  const window = new Float64Array(N);
  for (let i = 0; i < N; i++) window[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));

  const freqs = new Float64Array(N / 2 + 1);
  for (let k = 0; k <= N / 2; k++) freqs[k] = (k * sr) / N;

  const edges = [];
  const ratio = Math.pow(7800.0 / 60.0, 1 / numBands);
  for (let b = 0; b <= numBands; b++) edges.push(60.0 * Math.pow(ratio, b));

  const bandSum = new Float64Array(numBands);
  const centroids = [];
  const bandwidths = [];
  const rolloffs = [];
  const flatnesses = [];
  const zcrs = [];
  const rmsDbs = [];
  const crests = [];
  const hfRatios = [];

  const frameBuf = new Float64Array(N);
  for (const s of starts) {
    let zc = 0;
    let sqSum = 0;
    let peak = 0;
    for (let i = 0; i < N; i++) {
      const val = audio[s + i];
      frameBuf[i] = val * window[i];
      sqSum += val * val;
      const absVal = Math.abs(val);
      if (absVal > peak) peak = absVal;
      if (i > 0 && ((audio[s + i - 1] * val) < 0)) zc++;
    }
    const rms = Math.sqrt(sqSum / N + 1e-10);
    rmsDbs.push(20 * Math.log10(rms));
    crests.push(peak / (rms + 1e-8));
    zcrs.push(zc / (N - 1));

    const spec = fftReal512(frameBuf);
    let specSum = 1e-8;
    let weightedFreqSum = 0;
    let totalPower = 1e-8;
    let hfPower = 0;
    let logSpecSum = 0;

    for (let k = 0; k <= N / 2; k++) {
      const m = spec[k];
      const p = m * m;
      specSum += m;
      weightedFreqSum += m * freqs[k];
      totalPower += p;
      if (freqs[k] >= 1500.0) hfPower += p;
      logSpecSum += Math.log(m);
    }

    const centroid = weightedFreqSum / specSum;
    centroids.push(centroid);

    let bwSum = 0;
    let cumPower = 0;
    let rolloffFreq = 0;
    let foundRolloff = false;
    for (let k = 0; k <= N / 2; k++) {
      const diff = freqs[k] - centroid;
      bwSum += diff * diff * spec[k];
      cumPower += spec[k] * spec[k];
      if (!foundRolloff && cumPower >= 0.85 * totalPower) {
        rolloffFreq = freqs[k];
        foundRolloff = true;
      }
    }
    bandwidths.push(Math.sqrt(bwSum / specSum));
    rolloffs.push(rolloffFreq);
    flatnesses.push(Math.exp(logSpecSum / (N / 2 + 1)) / (specSum / (N / 2 + 1)));
    hfRatios.push(hfPower / totalPower);

    for (let b = 0; b < numBands; b++) {
      let bPower = 0;
      let count = 0;
      for (let k = 0; k <= N / 2; k++) {
        if (freqs[k] >= edges[b] && freqs[k] < edges[b + 1]) {
          bPower += spec[k] * spec[k];
          count++;
        }
      }
      if (count > 0) bandSum[b] += Math.log1p(bPower / count);
    }
  }

  const mean = arr => arr.reduce((a, b) => a + b, 0) / arr.length;
  const std = (arr, m) => Math.sqrt(arr.reduce((a, b) => a + (b - m) ** 2, 0) / arr.length);

  const bandMeans = Array.from(bandSum, v => v / starts.length);
  const bandMeanAvg = mean(bandMeans);
  const bandNorm = bandMeans.map(v => v - bandMeanAvg);

  const cMean = mean(centroids);
  const bwMean = mean(bandwidths);
  const roMean = mean(rolloffs);
  const zcrMean = mean(zcrs);
  const hfMean = mean(hfRatios);
  const sortedRms = [...rmsDbs].sort((a, b) => a - b);
  const p95 = sortedRms[Math.min(sortedRms.length - 1, Math.floor(0.95 * (sortedRms.length - 1)))];
  const p50 = sortedRms[Math.floor(0.5 * (sortedRms.length - 1))];

  return [
    ...bandNorm,
    cMean, std(centroids, cMean),
    bwMean, std(bandwidths, bwMean),
    roMean, std(rolloffs, roMean),
    mean(flatnesses),
    zcrMean, std(zcrs, zcrMean),
    mean(rmsDbs), p95 - p50,
    mean(crests),
    hfMean, std(hfRatios, hfMean),
  ];
}

function linear(input, weight, bias, relu = true) {
  const out = new Array(weight.length);
  for (let i = 0; i < weight.length; i++) {
    let sum = bias[i];
    const row = weight[i];
    for (let j = 0; j < row.length; j++) sum += row[j] * input[j];
    out[i] = relu ? Math.max(0, sum) : sum;
  }
  return out;
}

export function predictScreamFromWav(wavBuffer) {
  const model = loadScreamModel();
  if (!model) return { available: false, error: 'Trained scream model not found' };
  let audio = decodeWavToMono16k(wavBuffer);
  if (!audio) return { available: true, error: 'Invalid or too short WAV audio' };
  if (audio.length > 40000) {
    audio = audio.subarray(audio.length - 40000);
  }

  const raw = extractFeatures(audio, model);
  const scaled = raw.map((v, i) => (v - model.scaler_mean[i]) / (model.scaler_scale[i] || 1));

  const w = model.weights;
  const h1 = linear(scaled, w['net.0.weight'], w['net.0.bias'], true);
  const h2 = linear(h1, w['net.3.weight'], w['net.3.bias'], true);
  const logit = linear(h2, w['net.5.weight'], w['net.5.bias'], false)[0];
  const prob = 1 / (1 + Math.exp(-logit));

  const personalModel = loadPersonalVoiceModel();
  let personalProb = null;
  if (personalModel) {
    const pRaw = extractFeatures(audio, personalModel);
    const pScaled = pRaw.map((v, i) => (v - personalModel.scaler_mean[i]) / (personalModel.scaler_scale[i] || 1));
    const pw = personalModel.weights;
    const ph1 = linear(pScaled, pw['net.0.weight'], pw['net.0.bias'], true);
    const ph2 = linear(ph1, pw['net.3.weight'], pw['net.3.bias'], true);
    const plogit = linear(ph2, pw['net.5.weight'], pw['net.5.bias'], false)[0];
    personalProb = 1 / (1 + Math.exp(-plogit));
  }

  const effectiveProb = personalProb !== null ? personalProb : prob;
  const threat_level =
    effectiveProb >= 0.80 ? 'CODE_RED_CRITICAL' :
    effectiveProb >= 0.55 ? 'HIGH' :
    effectiveProb >= 0.30 ? 'LOW' : 'NOISE';

  return {
    available: true,
    scream_probability: Number(prob.toFixed(4)),
    personal_voice_probability: personalProb !== null ? Number(personalProb.toFixed(4)) : null,
    personal_voice_match: personalProb !== null ? personalProb >= 0.6 : null,
    is_scream: effectiveProb >= 0.6,
    threat_level,
    model_metrics: model.metrics,
  };
}
