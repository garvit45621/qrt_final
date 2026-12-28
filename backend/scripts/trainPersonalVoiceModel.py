"""Train a personal voice keyword model ('help' / 'bachao') for a specific user's voice."""

import argparse
import glob
import json
import os
import random

import numpy as np
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
import torch
import torch.nn as nn

from trainScreamModel import TARGET_SR, ScreamMLP, extract_features, load_mono_16k


def augment_clip(audio: np.ndarray) -> list[np.ndarray]:
    clips = [audio]
    # Slight gain and speed/pitch variations so 10-15 user clips generalize well
    for gain in (0.7, 1.3):
        clips.append(np.clip(audio * gain, -1.0, 1.0).astype(np.float32))
    for rate in (0.94, 1.06):
        idx = np.arange(0, len(audio), rate, dtype=np.float32)
        idx = idx[idx < len(audio) - 1]
        clips.append(np.interp(idx, np.arange(len(audio), dtype=np.float32), audio).astype(np.float32))
    return clips


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--voice-dir', default=os.path.join(os.path.dirname(__file__), '..', 'data', 'my_voice'))
    parser.add_argument('--neg-archive', default='/Users/garvitsarna/Downloads/archive-4/NotScreaming')
    parser.add_argument('--out', default=os.path.join(os.path.dirname(__file__), '..', 'models', 'personal_voice_model.json'))
    args = parser.parse_args()

    pos_files = sorted(glob.glob(os.path.join(args.voice_dir, 'trigger', '*.wav')))
    if len(pos_files) < 4:
        raise SystemExit(f'Need at least 4 recordings of your voice in {os.path.join(args.voice_dir, "trigger")} (found {len(pos_files)}).')

    neg_user_files = sorted(glob.glob(os.path.join(args.voice_dir, 'other', '*.wav')))
    neg_archive_files = sorted(glob.glob(os.path.join(args.neg_archive, '*.wav')))
    random.seed(42)
    if len(neg_archive_files) > 250:
        neg_archive_files = random.sample(neg_archive_files, 250)

    X_list, y_list = [], []
    for p in pos_files:
        audio = load_mono_16k(p)
        if audio is None:
            continue
        for aug in augment_clip(audio):
            X_list.append(extract_features(aug))
            y_list.append(1.0)

    for p in neg_user_files + neg_archive_files:
        audio = load_mono_16k(p)
        if audio is None:
            continue
        X_list.append(extract_features(audio))
        y_list.append(0.0)

    X = np.stack(X_list)
    y = np.array(y_list, dtype=np.float32)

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
    for _ in range(60):
        model.train()
        perm = torch.randperm(len(X_t))
        for i in range(0, len(X_t), 64):
            idx = perm[i : i + 64]
            optimizer.zero_grad()
            loss = criterion(model(X_t[idx]), y_t[idx])
            loss.backward()
            optimizer.step()

        model.eval()
        with torch.no_grad():
            probs = torch.sigmoid(model(X_val)).numpy()
            f1 = f1_score(y_test, (probs >= 0.5).astype(int))
            if f1 >= best_f1:
                best_f1 = f1
                best_state = {k: v.detach().cpu().numpy().tolist() for k, v in model.state_dict().items()}

    for k, v in model.state_dict().items():
        v.copy_(torch.tensor(best_state[k]))
    model.eval()
    with torch.no_grad():
        preds = (torch.sigmoid(model(X_val)).numpy() >= 0.5).astype(int)

    acc = accuracy_score(y_test, preds)
    f1 = f1_score(y_test, preds)
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, 'w') as f:
        json.dump({
            'version': 1,
            'sample_rate': TARGET_SR,
            'frame_len': 512,
            'hop_len': 256,
            'num_bands': 20,
            'scaler_mean': scaler.mean_.tolist(),
            'scaler_scale': scaler.scale_.tolist(),
            'weights': best_state,
            'metrics': {
                'user_positive_clips': len(pos_files),
                'negative_clips': len(neg_user_files) + len(neg_archive_files),
                'test_accuracy': round(float(acc), 4),
                'test_f1': round(float(f1), 4),
            },
        }, f)
    print(json.dumps({'success': True, 'accuracy': round(float(acc), 4), 'f1': round(float(f1), 4), 'user_clips': len(pos_files)}))


if __name__ == '__main__':
    main()
