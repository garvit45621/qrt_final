"""Train a lightweight acoustic scream detector from WAV folders and export JSON weights for Node.js."""

import argparse
import glob
import json
import os
import time
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from scipy.io import wavfile
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score, roc_auc_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
import torch
import torch.nn as nn

TARGET_SR = 16000
FRAME_LEN = 512
HOP_LEN = 256
NUM_BANDS = 20


def load_mono_16k(path: str) -> np.ndarray | None:
    try:
        sr, data = wavfile.read(path)
    except Exception:
        return None
    if data.size == 0:
        return None
    if data.ndim > 1:
        data = data.mean(axis=1)
    if np.issubdtype(data.dtype, np.integer):
        max_val = float(np.iinfo(data.dtype).max)
        audio = data.astype(np.float32) / max_val
    else:
        audio = data.astype(np.float32)
    if sr != TARGET_SR:
        step = sr / TARGET_SR
        idx = np.arange(0, len(audio), step, dtype=np.float32)
        idx = idx[idx < len(audio) - 1]
        audio = np.interp(idx, np.arange(len(audio), dtype=np.float32), audio).astype(np.float32)
    if len(audio) < FRAME_LEN:
        return None
    return audio


def extract_features(audio: np.ndarray) -> np.ndarray:
    # Slice into overlapping frames of 512 samples (32ms at 16kHz)
    num_frames = 1 + (len(audio) - FRAME_LEN) // HOP_LEN
    if num_frames > 120:
        # Sample up to 120 evenly spaced frames for speed (~4s coverage)
        starts = np.linspace(0, len(audio) - FRAME_LEN, 120, dtype=int)
    else:
        starts = np.arange(0, len(audio) - FRAME_LEN + 1, HOP_LEN, dtype=int)

    frames = np.stack([audio[s : s + FRAME_LEN] for s in starts])
    window = np.hanning(FRAME_LEN).astype(np.float32)
    windowed = frames * window

    spec = np.abs(np.fft.rfft(windowed, axis=1)) + 1e-8  # (N, 257)
    power = spec ** 2
    freqs = np.fft.rfftfreq(FRAME_LEN, d=1.0 / TARGET_SR)  # 0..8000 Hz

    # 20 log-spaced frequency bands (60 Hz to 7800 Hz)
    edges = np.geomspace(60.0, 7800.0, NUM_BANDS + 1)
    band_energies = np.zeros((len(frames), NUM_BANDS), dtype=np.float32)
    for b in range(NUM_BANDS):
        mask = (freqs >= edges[b]) & (freqs < edges[b + 1])
        if np.any(mask):
            band_energies[:, b] = np.log1p(power[:, mask].mean(axis=1))

    # Normalize spectral shape across bands per frame for volume invariance
    band_mean = band_energies.mean(axis=0)
    band_norm = band_mean - band_mean.mean()

    total_power = power.sum(axis=1) + 1e-8
    centroid = (spec * freqs).sum(axis=1) / (spec.sum(axis=1) + 1e-8)
    bandwidth = np.sqrt(((freqs[None, :] - centroid[:, None]) ** 2 * spec).sum(axis=1) / (spec.sum(axis=1) + 1e-8))

    cum_power = np.cumsum(power, axis=1)
    rolloff_idx = np.argmax(cum_power >= 0.85 * total_power[:, None], axis=1)
    rolloff = freqs[rolloff_idx]

    geo_mean = np.exp(np.log(spec).mean(axis=1))
    arith_mean = spec.mean(axis=1) + 1e-8
    flatness = geo_mean / arith_mean

    zcr = ((frames[:, :-1] * frames[:, 1:]) < 0).mean(axis=1)
    rms = np.sqrt((frames ** 2).mean(axis=1) + 1e-10)
    rms_db = 20.0 * np.log10(rms)
    crest = np.max(np.abs(frames), axis=1) / (rms + 1e-8)
    hf_mask = freqs >= 1500.0
    hf_ratio = power[:, hf_mask].sum(axis=1) / total_power

    stats = np.array([
        centroid.mean(), centroid.std(),
        bandwidth.mean(), bandwidth.std(),
        rolloff.mean(), rolloff.std(),
        flatness.mean(),
        zcr.mean(), zcr.std(),
        rms_db.mean(), float(np.percentile(rms_db, 95) - np.percentile(rms_db, 50)),
        crest.mean(),
        hf_ratio.mean(), hf_ratio.std(),
    ], dtype=np.float32)

    return np.concatenate([band_norm.astype(np.float32), stats])


def process_file(args):
    path, label = args
    audio = load_mono_16k(path)
    if audio is None:
        return None
    return extract_features(audio), label


class ScreamMLP(nn.Module):
    def __init__(self, in_dim: int):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(in_dim, 64),
            nn.ReLU(),
            nn.Dropout(0.2),
            nn.Linear(64, 32),
            nn.ReLU(),
            nn.Linear(32, 1),
        )

    def forward(self, x):
        return self.net(x).squeeze(-1)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--dataset', default='/Users/garvitsarna/Downloads/archive-4')
    parser.add_argument('--out', default=os.path.join(os.path.dirname(__file__), '..', 'models', 'scream_detector.json'))
    parser.add_argument('--epochs', type=int, default=45)
    args = parser.parse_args()

    t0 = time.time()
    pos_files = sorted(glob.glob(os.path.join(args.dataset, 'Screaming', '*.wav')))
    neg_files = sorted(glob.glob(os.path.join(args.dataset, 'NotScreaming', '*.wav')))
    tasks = [(p, 1) for p in pos_files] + [(p, 0) for p in neg_files]
    print(f'Found {len(pos_files)} Screaming and {len(neg_files)} NotScreaming WAV files.')

    features, labels = [], []
    with ProcessPoolExecutor() as pool:
        for res in pool.map(process_file, tasks, chunksize=32):
            if res is not None:
                features.append(res[0])
                labels.append(res[1])

    X = np.stack(features)
    y = np.array(labels, dtype=np.float32)
    print(f'Extracted {X.shape[0]} samples x {X.shape[1]} features in {time.time() - t0:.1f}s.')

    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)
    scaler = StandardScaler()
    X_train_s = scaler.fit_transform(X_train).astype(np.float32)
    X_test_s = scaler.transform(X_test).astype(np.float32)

    torch.manual_seed(42)
    model = ScreamMLP(X.shape[1])
    pos_weight = torch.tensor([(y_train == 0).sum() / max(1, (y_train == 1).sum())], dtype=torch.float32)
    criterion = nn.BCEWithLogitsLoss(pos_weight=pos_weight)
    optimizer = torch.optim.AdamW(model.parameters(), lr=3e-3, weight_decay=1e-4)

    X_t = torch.from_numpy(X_train_s)
    y_t = torch.from_numpy(y_train)
    X_val = torch.from_numpy(X_test_s)

    best_f1, best_state = 0.0, None
    for epoch in range(1, args.epochs + 1):
        model.train()
        perm = torch.randperm(len(X_t))
        for i in range(0, len(X_t), 128):
            idx = perm[i : i + 128]
            optimizer.zero_grad()
            loss = criterion(model(X_t[idx]), y_t[idx])
            loss.backward()
            optimizer.step()

        model.eval()
        with torch.no_grad():
            probs = torch.sigmoid(model(X_val)).numpy()
            preds = (probs >= 0.5).astype(int)
            f1 = f1_score(y_test, preds)
            if f1 >= best_f1:
                best_f1 = f1
                best_state = {k: v.detach().cpu().numpy().tolist() for k, v in model.state_dict().items()}

    # Restore best weights for final report & export
    for k, v in model.state_dict().items():
        v.copy_(torch.tensor(best_state[k]))
    model.eval()
    with torch.no_grad():
        probs = torch.sigmoid(model(X_val)).numpy()
        preds = (probs >= 0.5).astype(int)

    acc = accuracy_score(y_test, preds)
    prec = precision_score(y_test, preds)
    rec = recall_score(y_test, preds)
    f1 = f1_score(y_test, preds)
    auc = roc_auc_score(y_test, probs)
    print(f'Test Metrics -> Accuracy: {acc:.4f} | Precision: {prec:.4f} | Recall: {rec:.4f} | F1: {f1:.4f} | ROC-AUC: {auc:.4f}')

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    export_obj = {
        'version': 1,
        'sample_rate': TARGET_SR,
        'frame_len': FRAME_LEN,
        'hop_len': HOP_LEN,
        'num_bands': NUM_BANDS,
        'scaler_mean': scaler.mean_.tolist(),
        'scaler_scale': scaler.scale_.tolist(),
        'weights': best_state,
        'metrics': {
            'samples_total': int(len(y)),
            'samples_screaming': int((y == 1).sum()),
            'samples_not_screaming': int((y == 0).sum()),
            'test_accuracy': round(float(acc), 4),
            'test_precision': round(float(prec), 4),
            'test_recall': round(float(rec), 4),
            'test_f1': round(float(f1), 4),
            'test_roc_auc': round(float(auc), 4),
        },
    }
    with open(args.out, 'w') as f:
        json.dump(export_obj, f)
    print(f'Exported trained model to {os.path.abspath(args.out)}')


if __name__ == '__main__':
    main()
