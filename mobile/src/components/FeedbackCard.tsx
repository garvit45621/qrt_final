import React, { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { feedbackApi, FeedbackCategory } from '../services/feedbackApi';

const SOS_TAGS = ['Fast response', 'Slow arrival', 'Accidental Voice SOS', 'GPS inaccurate'];
const CATEGORIES: { id: FeedbackCategory; label: string }[] = [
  { id: 'voice_sos', label: 'Voice SOS' },
  { id: 'bug', label: 'Bug / GPS' },
  { id: 'feature', label: 'Feature' },
  { id: 'general', label: 'General' },
];

interface FeedbackCardProps {
  sosId?: string | null;
  userId?: string;
  onDone?: () => void;
}

export function FeedbackCard({ sosId, userId, onDone }: FeedbackCardProps) {
  const isPostSos = Boolean(sosId);
  const [category, setCategory] = useState<FeedbackCategory>(isPostSos ? 'sos_response' : 'general');
  const [rating, setRating] = useState<number>(isPostSos ? 5 : 0);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [anonymous, setAnonymous] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  };

  const handleSubmit = async () => {
    if (rating < 1 || rating > 5) {
      setError('Please tap a star rating (1–5).');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await feedbackApi.submitFeedback({
        sos_id: sosId || null,
        user_id: userId,
        category: isPostSos ? 'sos_response' : category,
        rating,
        tags: selectedTags,
        comment: comment.trim(),
        anonymous,
      });
      setSubmitted(true);
      setComment('');
      setSelectedTags([]);
      if (isPostSos) {
        setTimeout(() => onDone?.(), 1000);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send feedback.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted && isPostSos) {
    return (
      <View style={styles.card}>
        <Text style={styles.thankText}>Thank you! Your feedback helps us keep campus safer.</Text>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>
            {isPostSos ? 'Did help reach you safely?' : 'App & Safety Feedback'}
          </Text>
          <Text style={styles.subtitle}>
            {isPostSos
              ? 'Quick 10-second check to help improve QRT response.'
              : 'Tell us what works well or what we should improve.'}
          </Text>
        </View>
        {isPostSos && onDone && (
          <Pressable onPress={onDone} hitSlop={8}>
            <Text style={styles.skipText}>Skip</Text>
          </Pressable>
        )}
      </View>

      {!isPostSos && (
        <View style={styles.pillRow}>
          {CATEGORIES.map((c) => (
            <Pressable
              key={c.id}
              onPress={() => setCategory(c.id)}
              style={[styles.pill, category === c.id && styles.pillActive]}
            >
              <Text style={[styles.pillText, category === c.id && styles.pillTextActive]}>{c.label}</Text>
            </Pressable>
          ))}
        </View>
      )}

      <View style={styles.starRow}>
        {[1, 2, 3, 4, 5].map((star) => (
          <Pressable
            key={star}
            onPress={() => {
              setRating(star);
              setSubmitted(false);
            }}
            style={[styles.starBtn, rating >= star && styles.starBtnActive]}
          >
            <Text style={[styles.starText, rating >= star && styles.starTextActive]}>★</Text>
          </Pressable>
        ))}
        {rating > 0 && <Text style={styles.ratingLabel}>{rating}/5</Text>}
      </View>

      {isPostSos && (
        <View style={styles.pillRow}>
          {SOS_TAGS.map((tag) => {
            const active = selectedTags.includes(tag);
            return (
              <Pressable
                key={tag}
                onPress={() => toggleTag(tag)}
                style={[styles.pill, active && styles.pillActive]}
              >
                <Text style={[styles.pillText, active && styles.pillTextActive]}>{tag}</Text>
              </Pressable>
            );
          })}
        </View>
      )}

      <TextInput
        style={styles.input}
        placeholder="Optional note (e.g., arrival time, GPS, Voice SOS)…"
        placeholderTextColor="#8B7E74"
        value={comment}
        onChangeText={(t) => {
          setComment(t);
          setSubmitted(false);
        }}
        multiline
        maxLength={500}
      />

      {!isPostSos && (
        <View style={styles.anonRow}>
          <Text style={styles.anonLabel}>Send anonymously</Text>
          <Switch value={anonymous} onValueChange={setAnonymous} trackColor={{ true: '#E05A2B' }} />
        </View>
      )}

      {error && <Text style={styles.errorText}>{error}</Text>}
      {submitted && !isPostSos && <Text style={styles.thankText}>Feedback sent! Thank you.</Text>}

      <Pressable
        style={[styles.submitBtn, submitting && { opacity: 0.6 }]}
        disabled={submitting}
        onPress={handleSubmit}
      >
        <Text style={styles.submitBtnText}>{submitting ? 'Sending…' : 'Submit Feedback'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5DDD3',
    gap: 12,
  },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  title: { fontSize: 16, fontWeight: '700', color: '#1F1B16' },
  subtitle: { fontSize: 12, color: '#6E6359', marginTop: 2 },
  skipText: { fontSize: 13, fontWeight: '600', color: '#8B7E74' },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#D6C8B8',
    backgroundColor: '#FAF5EE',
  },
  pillActive: { backgroundColor: '#E05A2B', borderColor: '#E05A2B' },
  pillText: { fontSize: 12, fontWeight: '600', color: '#4A3F35' },
  pillTextActive: { color: '#FFFFFF' },
  starRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  starBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D6C8B8',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FAF5EE',
  },
  starBtnActive: { backgroundColor: '#FFF3E8', borderColor: '#E05A2B' },
  starText: { fontSize: 18, color: '#B5A89B' },
  starTextActive: { color: '#E05A2B' },
  ratingLabel: { fontSize: 13, fontWeight: '700', color: '#1F1B16', marginLeft: 4 },
  input: {
    borderWidth: 1,
    borderColor: '#E5DDD3',
    borderRadius: 12,
    padding: 10,
    fontSize: 13,
    color: '#1F1B16',
    minHeight: 54,
    textAlignVertical: 'top',
    backgroundColor: '#FCF9F5',
  },
  anonRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  anonLabel: { fontSize: 13, fontWeight: '600', color: '#4A3F35' },
  errorText: { fontSize: 12, fontWeight: '600', color: '#B91C1C' },
  thankText: { fontSize: 13, fontWeight: '700', color: '#15803D' },
  submitBtn: {
    backgroundColor: '#1F1B16',
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  submitBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});
