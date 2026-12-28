import React, { useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AnimatedCard } from '../../components/AnimatedCard';
import { PrimaryButton } from '../../components/PrimaryButton';
import { TopBar } from '../../components/TopBar';
import {
  contactsStorage,
  EmergencyContact,
} from '../../services/contactsStorage';
import { colors, fonts, radii, spacing } from '../../theme/tokens';

export default function ContactsScreen() {
  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [relation, setRelation] = useState('');

  useEffect(() => {
    void contactsStorage.getContacts().then(setContacts);
  }, []);

  const handleAdd = async () => {
    if (!name.trim() || !phone.trim()) {
      Alert.alert('Missing details', 'Please enter both name and phone number.');
      return;
    }
    const updated = await contactsStorage.addContact({
      name: name.trim(),
      phone: phone.trim(),
      relation: relation.trim() || 'Trusted Contact',
    });
    setContacts(updated);
    setName('');
    setPhone('');
    setRelation('');
  };

  const handleRemove = async (id: string) => {
    const updated = await contactsStorage.removeContact(id);
    setContacts(updated);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <TopBar
        title="Emergency Contacts"
        subtitle="Available offline · Notified on SOS"
        rightSlot={
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <Text style={styles.backText}>SOS</Text>
          </Pressable>
        }
      />

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <AnimatedCard variant="light" delayMs={40}>
          <Text style={styles.cardTitle}>Add Trusted Contact</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Full Name"
            placeholderTextColor={colors.textSecondary}
            style={styles.input}
          />
          <TextInput
            value={phone}
            onChangeText={setPhone}
            placeholder="Phone Number"
            placeholderTextColor={colors.textSecondary}
            keyboardType="phone-pad"
            style={styles.input}
          />
          <TextInput
            value={relation}
            onChangeText={setRelation}
            placeholder="Relation (e.g. Parent, Roommate)"
            placeholderTextColor={colors.textSecondary}
            style={styles.input}
          />
          <PrimaryButton label="Save Contact" onPress={handleAdd} style={styles.addBtn} />
        </AnimatedCard>

        <Text style={styles.sectionTitle}>Saved Contacts ({contacts.length})</Text>
        {contacts.length === 0 ? (
          <AnimatedCard variant="dark" delayMs={80}>
            <Text style={styles.emptyText}>
              No trusted contacts saved yet. Add at least one contact for offline SMS alerts during SOS.
            </Text>
          </AnimatedCard>
        ) : (
          contacts.map((contact, idx) => (
            <AnimatedCard key={contact.id} variant="dark" delayMs={80 + idx * 40}>
              <View style={styles.contactRow}>
                <View style={styles.contactInfo}>
                  <Text style={styles.contactName}>{contact.name}</Text>
                  <Text style={styles.contactMeta}>
                    {contact.relation} · {contact.phone}
                  </Text>
                </View>
                <Pressable onPress={() => handleRemove(contact.id)} style={styles.deleteBtn}>
                  <Ionicons name="trash-outline" size={20} color={colors.accent} />
                </Pressable>
              </View>
            </AnimatedCard>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.screenPadding,
    gap: spacing.gap,
    paddingBottom: 40,
  },
  backBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.accent,
  },
  backText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.textOnDark,
  },
  cardTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.textPrimary,
    marginBottom: 8,
  },
  input: {
    minHeight: 48,
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.textPrimary,
    backgroundColor: colors.background,
    marginTop: 10,
  },
  addBtn: {
    marginTop: 16,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.textPrimary,
    marginTop: 4,
  },
  emptyText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMutedOnDark,
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  contactInfo: {
    flex: 1,
    gap: 4,
  },
  contactName: {
    fontFamily: fonts.semiBold,
    fontSize: 16,
    color: colors.textOnDark,
  },
  contactMeta: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMutedOnDark,
  },
  deleteBtn: {
    padding: 8,
  },
});
