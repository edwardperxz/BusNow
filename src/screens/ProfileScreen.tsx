import { showAlert } from '../services/appAlert';
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Pressable,
  KeyboardAvoidingView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { CommonStyles, getTheme } from '../styles/colors';
import { useSettings } from '../context/SettingsContext';
import { useAuth } from '../context/AuthContext';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import { AppNavigation } from '../types/navigation';
import { clearLocalUserData, deleteCurrentAccount } from '../services/accountDeletion';
import { getDeletionErrorKey } from '../services/accountDeletionRules';

interface ProfileScreenProps {
  navigation: AppNavigation;
}

export default function ProfileScreen({ navigation }: ProfileScreenProps) {
  const { theme, language, t } = useSettings();
  const colors = getTheme(theme === 'dark');
  const { user, profile, isAnonymous, signOut, continueAsGuest, updateProfile, resetPassword } = useAuth();
  const { horizontalPadding } = useResponsiveLayout();

  const [editingName, setEditingName] = useState(false);
  const [nameValue, setNameValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [confirmingDeletion, setConfirmingDeletion] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);

  const isDriver = profile?.role === 'driver';

  const memberSince = React.useMemo(() => {
    const creationTime = user?.metadata?.creationTime;
    if (!creationTime) return null;
    const date = new Date(creationTime);
    if (Number.isNaN(date.getTime())) return null;
    return date.toLocaleDateString(language === 'es' ? 'es-ES' : 'en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  }, [user?.metadata?.creationTime, language]);

  // Sync nameValue when profile loads
  useEffect(() => {
    if (profile?.name !== undefined) {
      setNameValue(profile.name ?? '');
    }
  }, [profile?.name]);

  const handleBack = () => (navigation.goBack ? navigation.goBack() : navigation.navigate('settings'));

  const handleSaveName = async () => {
    try {
      setSaving(true);
      await updateProfile(nameValue);
      setEditingName(false);
    } catch (e: any) {
      showAlert(t('common.error'), e?.message ?? t('profile.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = () => {
    showAlert(
      t('profile.logoutConfirmTitle'),
      t('profile.logoutConfirmMessage'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('profile.logout'),
          style: 'destructive',
          onPress: async () => {
            try {
              await signOut();
              navigation.navigate('map');
            } catch {
              // Silently handle
            }
          },
        },
      ],
    );
  };

  const handleChangePassword = () => {
    const email = profile?.email;
    if (!email) return;
    showAlert(
      t('profile.changePassword'),
      // La confirmación PREGUNTA; no puede dar por enviado un correo que aún no ha salido, como
      // hacía antes reutilizando `auth.resetEmailSent` ("Te enviamos un enlace…"): quien cancelaba
      // se quedaba esperando un correo que nunca se mandó.
      t('profile.changePasswordConfirm').replace('{email}', email),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.confirm'),
          onPress: async () => {
            try {
              setSendingReset(true);
              await resetPassword(email);
              showAlert(
                t('auth.resetEmailSentTitle'),
                t('profile.changePasswordSent').replace('{email}', email),
              );
            } catch (e: any) {
              showAlert(t('common.error'), e?.message ?? t('profile.changePasswordError'));
            } finally {
              setSendingReset(false);
            }
          },
        },
      ],
    );
  };

  const cancelDeletion = () => {
    setConfirmingDeletion(false);
    setDeletePassword('');
  };

  // Primero se explica qué se pierde; la contraseña se pide después, en la propia pantalla.
  const handleDeleteAccount = () => {
    showAlert(t('profile.deleteAccountConfirmTitle'), t('profile.deleteAccountConfirmMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('profile.deleteAccountContinue'),
        style: 'destructive',
        onPress: () => setConfirmingDeletion(true),
      },
    ]);
  };

  const handleConfirmDeletion = async () => {
    const uid = user?.uid;
    if (!uid || !deletePassword || deleting) return;

    setDeleting(true);
    try {
      await deleteCurrentAccount(deletePassword);
    } catch (error) {
      setDeleting(false);
      setDeletePassword('');
      showAlert(t('common.error'), t(`profile.${getDeletionErrorKey(error)}`), [{ text: t('common.close') }]);
      return;
    }

    await clearLocalUserData(uid);
    try {
      await signOut();
      await continueAsGuest();
    } catch (error) {
      console.warn('[ProfileScreen] No se pudo volver a invitado:', error);
    }
    setDeleting(false);
    cancelDeletion();
    navigation.navigate('map');
    showAlert(t('profile.deleteAccountDoneTitle'), t('profile.deleteAccountDoneMessage'), [
      { text: t('common.close') },
    ]);
  };

  const getRoleBadgeIcon = (): string => {
    if (profile?.role === 'driver') return 'bus';
    if (profile?.role === 'admin') return 'shield-checkmark';
    return 'person-outline';
  };

  const getRoleBadgeLabel = (): string => {
    if (profile?.role === 'driver') return t('profile.driverBadge');
    if (profile?.role === 'admin') return t('profile.adminBadge');
    return t('profile.passengerBadge');
  };

  const renderAnonymous = () => (
    <View style={styles.emptyContainer}>
      <Ionicons name="lock-closed-outline" size={48} color={colors.gray300} />
      <Text style={[styles.emptyTitle, { color: colors.gray500 }]}>
        {t('profile.loginRequired')}
      </Text>
      <Text style={[styles.emptySubtitle, { color: colors.gray400 }]}>
        {t('profile.loginSubtitle')}
      </Text>
      <TouchableOpacity
        onPress={() => navigation.navigate('auth')}
        style={[styles.loginButton, { backgroundColor: colors.primary }]}
        activeOpacity={0.8}
      >
        <Text style={styles.loginButtonText}>
          {t('auth.loginButton')}
        </Text>
      </TouchableOpacity>
    </View>
  );

  const getInitial = (): string => {
    const name = profile?.name ?? profile?.email ?? '?';
    return name.charAt(0).toUpperCase();
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.gray100 }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.white }]}>
        <Pressable
          onPress={handleBack}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
        >
          <Ionicons name="arrow-back" size={22} color={colors.primary} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.gray800 }]} numberOfLines={1}>
          {t('profile.title')}
        </Text>
      </View>

      {isAnonymous || !profile ? (
        renderAnonymous()
      ) : (
        <KeyboardAvoidingView style={styles.container} behavior="padding">
        <ScrollView
          contentContainerStyle={[styles.scrollContent, { paddingHorizontal: horizontalPadding }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Avatar + name */}
          <View style={styles.avatarSection}>
            <View style={[styles.avatarCircle, { backgroundColor: colors.primary }]}>
              <Text style={styles.avatarText}>{getInitial()}</Text>
            </View>
            <Text style={[styles.userName, { color: colors.gray800 }]}>
              {profile.name || t('profile.noName')}
            </Text>
            <View style={[styles.roleBadge, { backgroundColor: `${colors.primary}15` }]}>
              <Ionicons name={getRoleBadgeIcon() as any} size={14} color={colors.primary} />
              <Text style={[styles.roleBadgeText, { color: colors.primary }]}>
                {getRoleBadgeLabel()}
              </Text>
            </View>
          </View>

          {/* Personal Info */}
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.gray400 }]}>
              {t('profile.personalInfo')}
            </Text>
            <View style={[styles.infoCard, { backgroundColor: colors.white }]}>
              {/* Name */}
              <View style={styles.infoRow}>
                <Text style={[styles.infoLabel, { color: colors.gray400 }]}>
                  {t('profile.name')}
                </Text>
                {editingName ? (
                  <>
                  <View style={styles.editNameRow}>
                    <TextInput
                      value={nameValue}
                      onChangeText={setNameValue}
                      style={[
                        styles.nameInput,
                        {
                          borderColor: colors.primary,
                          color: colors.gray800,
                          backgroundColor: colors.gray100,
                        },
                      ]}
                      autoFocus
                      returnKeyType="done"
                      onSubmitEditing={handleSaveName}
                    />
                    <TouchableOpacity
                      onPress={handleSaveName}
                      disabled={saving}
                      style={[
                        styles.saveButton,
                        { backgroundColor: colors.primary, opacity: saving ? 0.6 : 1 },
                      ]}
                      activeOpacity={0.7}
                    >
                      {saving ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Text style={styles.saveButtonText}>{t('common.save')}</Text>
                      )}
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => {
                        setNameValue(profile.name ?? '');
                        setEditingName(false);
                      }}
                      style={styles.cancelEditButton}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons name="close-circle-outline" size={22} color={colors.gray400} />
                    </TouchableOpacity>
                  </View>
                  <Text style={[styles.editHint, { color: colors.gray400 }]}>
                    {t('profile.editNameHint')}
                  </Text>
                  </>
                ) : (
                  <TouchableOpacity
                    onPress={() => {
                      setNameValue(profile.name ?? '');
                      setEditingName(true);
                    }}
                    style={styles.editableValueRow}
                  >
                    <Text style={[styles.infoValue, { color: colors.gray800 }]} numberOfLines={1}>
                      {profile.name || t('profile.noName')}
                    </Text>
                    <Ionicons name="pencil-outline" size={16} color={colors.primary} />
                  </TouchableOpacity>
                )}
              </View>

              <View style={[styles.divider, { backgroundColor: colors.gray200 }]} />

              {/* Email */}
              <View style={styles.infoRow}>
                <Text style={[styles.infoLabel, { color: colors.gray400 }]}>
                  {t('profile.email')}
                </Text>
                <Text style={[styles.infoValue, { color: colors.gray800 }]} numberOfLines={1}>
                  {profile.email || '—'}
                </Text>
              </View>

              <View style={[styles.divider, { backgroundColor: colors.gray200 }]} />

              {/* Role */}
              <View style={styles.infoRow}>
                <Text style={[styles.infoLabel, { color: colors.gray400 }]}>
                  {t('profile.role')}
                </Text>
                <View style={styles.roleInfoRow}>
                  <Ionicons name={getRoleBadgeIcon() as any} size={16} color={colors.primary} style={{ marginRight: 6 }} />
                  <Text style={[styles.infoValue, { color: colors.gray800 }]}>
                    {getRoleBadgeLabel()}
                  </Text>
                </View>
              </View>

              {/* Bus number (drivers only) */}
              {isDriver && profile.busNumber ? (
                <>
                  <View style={[styles.divider, { backgroundColor: colors.gray200 }]} />
                  <View style={styles.infoRow}>
                    <Text style={[styles.infoLabel, { color: colors.gray400 }]}>
                      {t('profile.busNumber')}
                    </Text>
                    <View style={styles.roleInfoRow}>
                      <Ionicons name="bus-outline" size={16} color={colors.primary} style={{ marginRight: 6 }} />
                      <Text style={[styles.infoValue, { color: colors.gray800 }]}>
                        {profile.busNumber}
                      </Text>
                    </View>
                  </View>
                </>
              ) : null}

              {/* Member since */}
              {memberSince ? (
                <>
                  <View style={[styles.divider, { backgroundColor: colors.gray200 }]} />
                  <View style={styles.infoRow}>
                    <Text style={[styles.infoLabel, { color: colors.gray400 }]}>
                      {t('profile.memberSince')}
                    </Text>
                    <Text style={[styles.infoValue, { color: colors.gray800 }]}>
                      {memberSince}
                    </Text>
                  </View>
                </>
              ) : null}
            </View>
          </View>

          {/* Preferences */}
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.gray400 }]}>
              {t('profile.preferences')}
            </Text>
            <TouchableOpacity
              onPress={() => navigation.navigate('settings')}
              style={[styles.actionCard, { backgroundColor: colors.white }]}
              activeOpacity={0.7}
            >
              <View style={[styles.actionIconContainer, { backgroundColor: `${colors.secondary}12` }]}>
                <Ionicons name="settings-outline" size={20} color={colors.secondary} />
              </View>
              <Text style={[styles.actionLabel, { color: colors.gray800 }]}>
                {t('profile.goToSettings')}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={colors.gray300} />
            </TouchableOpacity>
          </View>

          {/* Account Actions */}
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.gray400 }]}>
              {t('profile.accountActions')}
            </Text>
            {profile.email ? (
              <TouchableOpacity
                onPress={handleChangePassword}
                disabled={sendingReset}
                style={[styles.actionCard, { backgroundColor: colors.white, opacity: sendingReset ? 0.6 : 1 }]}
                activeOpacity={0.7}
              >
                <View style={[styles.actionIconContainer, { backgroundColor: `${colors.secondary}12` }]}>
                  <Ionicons name="key-outline" size={20} color={colors.secondary} />
                </View>
                <Text style={[styles.actionLabel, { color: colors.gray800 }]}>
                  {t('profile.changePassword')}
                </Text>
                {sendingReset ? (
                  <ActivityIndicator size="small" color={colors.secondary} />
                ) : (
                  <Ionicons name="chevron-forward" size={18} color={colors.gray300} />
                )}
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              onPress={handleLogout}
              style={[styles.actionCard, styles.logoutCard, { backgroundColor: colors.white }]}
              activeOpacity={0.7}
            >
              <View style={[styles.actionIconContainer, { backgroundColor: `${colors.error}12` }]}>
                <Ionicons name="log-out-outline" size={20} color={colors.error} />
              </View>
              <Text style={[styles.actionLabel, { color: colors.error }]}>
                {t('profile.logout')}
              </Text>
            </TouchableOpacity>

            {confirmingDeletion ? (
              <View style={[styles.infoCard, { backgroundColor: colors.white }]}>
                <Text style={[styles.infoValue, { color: colors.gray800 }]}>
                  {t('profile.deleteAccountPasswordPrompt')}
                </Text>
                <TextInput
                  value={deletePassword}
                  onChangeText={setDeletePassword}
                  secureTextEntry
                  autoFocus
                  autoCapitalize="none"
                  autoComplete="current-password"
                  textContentType="password"
                  editable={!deleting}
                  placeholder={t('profile.deleteAccountPasswordPlaceholder')}
                  placeholderTextColor={colors.gray400}
                  accessibilityLabel={t('profile.deleteAccountPasswordPlaceholder')}
                  returnKeyType="done"
                  onSubmitEditing={handleConfirmDeletion}
                  style={[
                    styles.deletePasswordInput,
                    { borderColor: colors.gray300, color: colors.gray800, backgroundColor: colors.gray100 },
                  ]}
                />
                <TouchableOpacity
                  onPress={handleConfirmDeletion}
                  disabled={deleting || !deletePassword}
                  style={[
                    styles.deleteConfirmButton,
                    { backgroundColor: colors.error, opacity: deleting || !deletePassword ? 0.6 : 1 },
                  ]}
                  accessibilityRole="button"
                  activeOpacity={0.8}
                >
                  {deleting ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.saveButtonText}>{t('profile.deleteAccountSubmit')}</Text>
                  )}
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={cancelDeletion}
                  disabled={deleting}
                  style={styles.deleteCancelButton}
                  accessibilityRole="button"
                >
                  <Text style={[styles.infoValue, { color: colors.gray500 }]}>{t('common.cancel')}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                onPress={handleDeleteAccount}
                style={[styles.actionCard, { backgroundColor: colors.white }]}
                accessibilityRole="button"
                activeOpacity={0.7}
              >
                <View style={[styles.actionIconContainer, { backgroundColor: `${colors.error}12` }]}>
                  <Ionicons name="trash-outline" size={20} color={colors.error} />
                </View>
                <Text style={[styles.actionLabel, { color: colors.error }]}>
                  {t('profile.deleteAccount')}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Bottom spacing */}
          <View style={{ height: 24 }} />
        </ScrollView>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    ...CommonStyles.cardShadow,
  },
  backButton: {
    padding: 8,
    marginRight: 12,
  },
  headerTitle: {
    ...CommonStyles.typography.h2,
    flex: 1,
  },
  scrollContent: {
    paddingTop: 16,
    paddingBottom: 24,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 80,
    paddingHorizontal: 32,
  },
  emptyTitle: {
    ...CommonStyles.typography.h3,
    textAlign: 'center',
    marginTop: 16,
  },
  emptySubtitle: {
    ...CommonStyles.typography.body,
    textAlign: 'center',
    marginTop: 8,
  },
  editHint: {
    ...CommonStyles.typography.small,
    marginTop: 8,
  },
  loginButton: {
    marginTop: 24,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 10,
  },
  loginButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 16,
  },
  avatarSection: {
    alignItems: 'center',
    marginVertical: 24,
  },
  avatarCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  avatarText: {
    fontSize: 32,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  userName: {
    ...CommonStyles.typography.h3,
    marginBottom: 8,
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    gap: 6,
  },
  roleBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    ...CommonStyles.typography.small,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  infoCard: {
    borderRadius: 14,
    padding: 16,
    gap: 0,
    ...CommonStyles.cardShadow,
  },
  infoRow: {
    paddingVertical: 12,
  },
  infoLabel: {
    ...CommonStyles.typography.small,
    marginBottom: 4,
  },
  infoValue: {
    ...CommonStyles.typography.bodyMedium,
  },
  divider: {
    height: 1,
  },
  editableValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  editNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  nameInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 16,
  },
  saveButton: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  saveButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
  },
  cancelEditButton: {
    padding: 4,
  },
  actionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    ...CommonStyles.cardShadow,
  },
  actionIconContainer: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  actionLabel: {
    ...CommonStyles.typography.bodyMedium,
    flex: 1,
  },
  logoutCard: {
    borderColor: `${getTheme(false).error}30`,
    borderWidth: 1,
  },
  deletePasswordInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    marginTop: 12,
  },
  deleteConfirmButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    marginTop: 12,
  },
  deleteCancelButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
