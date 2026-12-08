import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppHeader from '../components/ui/AppHeader';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useAppTheme } from '../hooks/useAppTheme';
import { useLoad } from '../features/support/useLoad';
import { showAlert } from '../services/appAlert';
import {
  createTicket,
  getMyTickets,
  getTicketMessages,
  replyTicket,
  type Ticket,
} from '../services/supportService';
import { contentWidth, radius, spacing, type } from '../styles/tokens';
import { AppNavigation } from '../types/navigation';

/** Ejecuta un envío bloqueando el botón y avisando si falla. */
function useSend() {
  const { t } = useSettings();
  const [sending, setSending] = useState(false);

  const send = async (action: () => Promise<void>) => {
    setSending(true);
    try {
      await action();
    } catch (error) {
      showAlert(t('support.title'), error instanceof Error ? error.message : t('support.sendError'));
    } finally {
      setSending(false);
    }
  };

  return { sending, send };
}

function Field(props: React.ComponentProps<typeof TextInput>) {
  const { colors } = useAppTheme();
  return (
    <TextInput
      {...props}
      accessibilityLabel={props.placeholder}
      placeholderTextColor={colors.textMuted}
      style={[
        type.body,
        styles.input,
        props.multiline && styles.multiline,
        { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    />
  );
}

function TicketCard({ ticket }: { ticket: Ticket }) {
  const [open, setOpen] = useState(false);
  const { t } = useSettings();
  const { colors } = useAppTheme();

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Text style={[type.bodyStrong, { color: colors.text }]}>{ticket.subject}</Text>
        <Text style={[type.caption, { color: colors.textMuted }]}>{t(`support.status_${ticket.status}`)}</Text>
      </Pressable>
      {open ? <Conversation ticket={ticket} /> : null}
    </View>
  );
}

function Conversation({ ticket }: { ticket: Ticket }) {
  const { t } = useSettings();
  const { colors } = useAppTheme();
  const load = useCallback(() => getTicketMessages(ticket.id), [ticket.id]);
  const { data, failed, reload } = useLoad(load);
  const [reply, setReply] = useState('');
  const { sending, send } = useSend();

  return (
    <View style={styles.conversation}>
      <Text style={[type.body, { color: colors.text }]}>{ticket.description}</Text>
      {failed ? <Button variant="ghost" label={t('common.retry')} onPress={() => void reload()} /> : null}
      {data === null && !failed ? <ActivityIndicator color={colors.primaryText} /> : null}
      {data?.map((message) => (
        <View
          key={message.id}
          style={[styles.message, { backgroundColor: message.fromSupport ? colors.primarySoft : colors.background }]}
        >
          <Text style={[type.caption, { color: colors.textMuted }]}>
            {message.fromSupport ? t('support.fromSupport') : t('support.you')}
          </Text>
          <Text style={[type.body, { color: colors.text }]}>{message.message}</Text>
        </View>
      ))}
      {ticket.status !== 'closed' ? (
        <>
          <Field placeholder={t('support.replyPlaceholder')} value={reply} onChangeText={setReply} maxLength={2000} multiline />
          <Button
            variant="secondary"
            label={t('support.reply')}
            loading={sending}
            disabled={!reply.trim()}
            onPress={() =>
              void send(async () => {
                await replyTicket(ticket.id, reply.trim());
                setReply('');
                await reload();
              })
            }
          />
        </>
      ) : null}
    </View>
  );
}

export default function SupportScreen({ navigation }: { navigation: AppNavigation }) {
  const { t } = useSettings();
  const { colors } = useAppTheme();
  const { user } = useAuth();
  const uid = user?.uid;
  const load = useCallback(async () => (uid ? getMyTickets(uid) : []), [uid]);
  const { data, failed, reload } = useLoad(load);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const { sending, send } = useSend();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['bottom']}>
      <AppHeader
        title={t('support.title')}
        onBack={() => (navigation.goBack ? navigation.goBack() : navigation.navigate('settings'))}
      />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {!uid ? (
          <EmptyState icon="log-in-outline" title={t('support.signInRequired')} />
        ) : (
          <>
            <Text style={[type.heading, { color: colors.text }]}>{t('support.newTicket')}</Text>
            <Field placeholder={t('support.subject')} value={subject} onChangeText={setSubject} maxLength={120} />
            <Field
              placeholder={t('support.description')}
              value={description}
              onChangeText={setDescription}
              maxLength={2000}
              multiline
            />
            <Button
              label={t('support.send')}
              loading={sending}
              disabled={!subject.trim() || !description.trim()}
              onPress={() =>
                void send(async () => {
                  await createTicket(subject.trim(), description.trim());
                  setSubject('');
                  setDescription('');
                  await reload();
                })
              }
            />

            <Text style={[type.heading, styles.listTitle, { color: colors.text }]}>{t('support.mine')}</Text>
            {failed ? <Button variant="ghost" label={t('common.retry')} onPress={() => void reload()} /> : null}
            {data === null && !failed ? <ActivityIndicator color={colors.primaryText} /> : null}
            {data?.length === 0 ? (
              <Text style={[type.body, { color: colors.textMuted }]}>{t('support.empty')}</Text>
            ) : null}
            {data?.map((ticket) => <TicketCard key={ticket.id} ticket={ticket} />)}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.sm, width: '100%', maxWidth: contentWidth.reading, alignSelf: 'center' },
  listTitle: { marginTop: spacing.lg },
  card: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md },
  conversation: { marginTop: spacing.sm, gap: spacing.sm },
  message: { borderRadius: radius.sm, padding: spacing.sm },
  input: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, minHeight: 48 },
  multiline: { minHeight: 100, textAlignVertical: 'top' },
});
