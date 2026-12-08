import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import Button from '../../components/ui/Button';
import { useAppTheme } from '../../hooks/useAppTheme';
import { radius, spacing, TOUCH_TARGET, type } from '../../styles/tokens';
import type { Language } from '../../services/i18n';
import { UI } from './content';

const COMMENT_MAX = 500;

interface Props {
  language: Language;
  onSent: () => void;
  onSkip: () => void;
}

export default function FeedbackForm({ language, onSent, onSkip }: Props) {
  const { colors } = useAppTheme();
  const ui = UI[language];
  const [answer, setAnswer] = useState<string | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);

  const send = async () => {
    setSending(true);
    setFailed(false);
    try {
      const response = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ answer, role, comment: comment.trim(), language }),
      });
      if (!response.ok) throw new Error(String(response.status));
      onSent();
    } catch {
      setFailed(true);
      setSending(false);
    }
  };

  const options = (values: Record<string, string>, selected: string | null, select: (value: string) => void) => (
    <View style={styles.options}>
      {Object.entries(values).map(([value, label]) => {
        const active = value === selected;
        return (
          <Pressable
            key={value}
            onPress={() => select(value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            style={[
              styles.option,
              { borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.primary : colors.surface },
            ]}
          >
            <Text style={[type.bodyStrong, { color: active ? colors.onPrimary : colors.text }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );

  return (
    <View style={styles.form}>
      <Text style={[type.title, { color: colors.text }]} accessibilityRole="header">{ui.feedbackTitle}</Text>
      <Text style={[type.body, { color: colors.textMuted }]}>{ui.feedbackBody}</Text>
      {options(ui.answers, answer, setAnswer)}
      <Text style={[type.bodyStrong, { color: colors.text }]}>{ui.roleTitle}</Text>
      {options(ui.roles, role, setRole)}
      <Text style={[type.bodyStrong, { color: colors.text }]}>{ui.commentTitle}</Text>
      <TextInput
        value={comment}
        onChangeText={setComment}
        maxLength={COMMENT_MAX}
        multiline
        accessibilityLabel={ui.commentTitle}
        style={[type.body, styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
      />
      {failed ? <Text style={[type.caption, { color: colors.error }]}>{ui.sendError}</Text> : null}
      <Button label={ui.send} onPress={() => void send()} disabled={!answer} loading={sending} />
      <Button label={ui.noThanks} onPress={onSkip} variant="ghost" />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.md },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  option: {
    minHeight: TOUCH_TARGET,
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
  },
  input: { minHeight: 88, borderWidth: 1, borderRadius: radius.md, padding: spacing.md, textAlignVertical: 'top' },
});
