import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import CoordinatePickerMap from '../features/admin/components/CoordinatePickerMap';
import AdminExcelImportPanel from '../features/admin/components/AdminExcelImportPanel';
import { AdminImportSection, ParsedExcelRow } from '../features/admin/import/excelSchemas';
import { RouteData, RouteItem, RouteStop } from '../features/routes/types';
import { useSettings } from '../context/SettingsContext';
import {
  AdminBusRecord,
  AdminBatchImportResponse,
  AdminCityRecord,
  AdminRole,
  AdminTicketRecord,
  AdminUserRecord,
  BusStatus,
  TicketStatus,
  assignTicket,
  callableErrorMessage,
  createUserAdmin,
  createCityAdmin,
  deleteBusAdmin,
  deleteCityAdmin,
  deleteTicketAdmin,
  deleteUserAdmin,
  listBuses,
  listCities,
  listTickets,
  listUsers,
  updateBusAdmin,
  updateCityAdmin,
  updateUserAdmin,
  batchImportAdmin,
} from '../services/adminApi';
import { createRoute, deleteRoute, getAdminRoutes, getRouteDetail, RouteUpsertInput, updateRoute } from '../services/routesApi';
import { CommonStyles, getTheme } from '../styles/colors';
import { AppNavigation } from '../types/navigation';

// ─── Iconos de emoji para la UI ─────────────────────────────────────────────
const ICONS = {
  routes: '🚌',
  stops: '📍',
  users: '👥',
  buses: '🚍',
  tickets: '🎫',
  cities: '🏙️',
  back: '←',
  refresh: '🔄',
  edit: '✏️',
  delete: '🗑️',
  add: '➕',
  map: '🗺️',
  download: '📥',
  upload: '📤',
  check: '✅',
  warning: '⚠️',
  info: 'ℹ️',
};

// ─── Utilidades ──────────────────────────────────────────────────────────────
function asNumber(value: string): number {
  return Number(value);
}

function isCoordinateValid(lat: number, lng: number) {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

function toSlug(value: string) {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function isValidTime(value: string) {
  return /^([01]\d|2[0-3]):([0-5]\d)$/.test(value);
}

function stopToInput(stop: RouteStop, index: number) {
  return {
    id: stop.id,
    name: stop.name,
    time: stop.time,
    coordinates: {
      latitude: Number(stop.coordinates.latitude ?? 0),
      longitude: Number(stop.coordinates.longitude ?? 0),
    },
    isActive: Boolean(stop.isActive ?? true),
    order: Number(stop.order ?? index + 1),
  };
}

// ─── Formularios vacíos ──────────────────────────────────────────────────────
interface RouteFormState {
  name: string; code: string; origin: string; midpoint: string; destination: string;
  frequency: string; fare: string; color: string; status: 'active' | 'limited' | 'maintenance';
  startLat: string; startLng: string; midLat: string; midLng: string; endLat: string; endLng: string;
}
interface StopFormState {
  id: string; name: string; time: string; latitude: string; longitude: string; isActive: boolean; order: number;
}
interface UserFormState {
  email: string; password: string; name: string; role: AdminRole; cityId: string; isActive: boolean;
}
interface BusFormState {
  busId: string; busLabel: string; routeId: string; cityId: string; status: BusStatus; isActive: boolean; latitude: string; longitude: string;
}
interface TicketFormState {
  ticketId: string; assignedTo: string; status: TicketStatus;
}
interface CityFormState {
  cityId: string; name: string; state: string; country: string; isActive: boolean; centerLat: string; centerLng: string;
}

type AdminSection = 'routes' | 'stops' | 'users' | 'buses' | 'tickets' | 'cities';
type CoordinateTarget = 'routeStart' | 'routeMid' | 'routeEnd' | 'stop' | 'bus' | 'city';

const EMPTY_ROUTE_FORM: RouteFormState = { name: '', code: '', origin: '', midpoint: '', destination: '', frequency: '', fare: '', color: '#1976D2', status: 'active', startLat: '', startLng: '', midLat: '', midLng: '', endLat: '', endLng: '' };
const EMPTY_STOP_FORM: StopFormState = { id: '', name: '', time: '--:--', latitude: '', longitude: '', isActive: true, order: 1 };
const EMPTY_USER_FORM: UserFormState = { email: '', password: '', name: '', role: 'passenger', cityId: '', isActive: true };
const EMPTY_BUS_FORM: BusFormState = { busId: '', busLabel: '', routeId: '', cityId: '', status: 'inactive', isActive: false, latitude: '', longitude: '' };
const EMPTY_TICKET_FORM: TicketFormState = { ticketId: '', assignedTo: '', status: 'in_progress' };
const EMPTY_CITY_FORM: CityFormState = { cityId: '', name: '', state: '', country: 'Panama', isActive: true, centerLat: '', centerLng: '' };

// ─── Componentes reutilizables ───────────────────────────────────────────────

/** Tarjeta de estadística rápida */
function StatCard({ icon, label, value, color }: { icon: string; label: string; value: string | number; color: string }) {
  return (
    <View style={{ flex: 1, minWidth: 100, backgroundColor: color + '15', borderRadius: 12, padding: 12, alignItems: 'center', borderWidth: 1, borderColor: color + '30' }}>
      <Text style={{ fontSize: 24 }}>{icon}</Text>
      <Text style={{ fontSize: 22, fontWeight: '700', color, marginTop: 4 }}>{value}</Text>
      <Text style={{ fontSize: 11, color: '#737373', textAlign: 'center', marginTop: 2 }}>{label}</Text>
    </View>
  );
}

/** Badge de estado con color */
function StatusBadge({ text, color }: { text: string; color: string }) {
  return (
    <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: color + '18', borderWidth: 1, borderColor: color + '40' }}>
      <Text style={{ fontSize: 12, fontWeight: '600', color }}>{text}</Text>
    </View>
  );
}

/** Tarjeta contenedora con título */
function SectionCard({ title, subtitle, children, style }: { title: string; subtitle?: string; children: React.ReactNode; style?: any }) {
  const { theme } = useSettings();
  const colors = getTheme(theme === 'dark');
  return (
    <View style={[{ backgroundColor: colors.white, borderRadius: 16, padding: 16, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8, elevation: 3 }, style]}>
      <Text style={{ ...CommonStyles.typography.h3, color: colors.gray800, marginBottom: subtitle ? 4 : 12 }}>{title}</Text>
      {subtitle && <Text style={{ fontSize: 13, color: colors.gray500, marginBottom: 12 }}>{subtitle}</Text>}
      {children}
    </View>
  );
}

/** Fila de datos con icono, título, subtitulo y acciones */
function DataRow({ icon, title, subtitle, rightContent, actions, onPress }: { icon?: string; title: string; subtitle?: string; rightContent?: React.ReactNode; actions?: Array<{ icon: string; label: string; color: string; onPress: () => void }>; onPress?: () => void }) {
  const { theme } = useSettings();
  const colors = getTheme(theme === 'dark');
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={!onPress && !actions}
      style={{ flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: 12, backgroundColor: colors.gray100, marginBottom: 8, gap: 12 }}
    >
      {icon && <Text style={{ fontSize: 22 }}>{icon}</Text>}
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, fontWeight: '600', color: colors.gray800 }}>{title}</Text>
        {subtitle && <Text style={{ fontSize: 13, color: colors.gray500, marginTop: 2 }}>{subtitle}</Text>}
      </View>
      {rightContent}
      {actions?.map((action, i) => (
        <TouchableOpacity key={i} onPress={action.onPress} style={{ padding: 8 }}>
          <Text style={{ fontSize: 18 }}>{action.icon}</Text>
        </TouchableOpacity>
      ))}
    </TouchableOpacity>
  );
}

/** Selector de opciones tipo chips */
function ChipSelector({ title, value, options, onSelect }: { title: string; value: string; options: Array<{ value: string; label: string }>; onSelect: (v: string) => void }) {
  const { theme } = useSettings();
  const colors = getTheme(theme === 'dark');
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ fontSize: 13, fontWeight: '600', color: colors.gray600 }}>{title}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {options.map((opt) => {
          const selected = value === opt.value;
          return (
            <TouchableOpacity key={opt.value} onPress={() => onSelect(opt.value)} style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1.5, borderColor: selected ? colors.primary : colors.gray300, backgroundColor: selected ? colors.primary : colors.white }}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: selected ? '#FFFFFF' : colors.gray700 }}>{opt.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** Campo de formulario con label */
function FormField({ label, value, onChangeText, placeholder, multiline, secureTextEntry, keyboardType, autoCapitalize, helpText }: { label: string; value: string; onChangeText: (v: string) => void; placeholder: string; multiline?: boolean; secureTextEntry?: boolean; keyboardType?: 'email-address' | 'numeric'; autoCapitalize?: 'none' | 'characters' | 'words' | 'sentences'; helpText?: string }) {
  const { theme } = useSettings();
  const colors = getTheme(theme === 'dark');
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 13, fontWeight: '600', color: colors.gray600 }}>{label}</Text>
      <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} multiline={multiline} secureTextEntry={secureTextEntry} keyboardType={keyboardType} autoCapitalize={autoCapitalize} style={{ borderWidth: 1.5, borderColor: colors.gray300, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: colors.gray800, backgroundColor: colors.white, fontSize: 14 }} />
      {helpText && <Text style={{ fontSize: 11, color: colors.gray400 }}>{helpText}</Text>}
    </View>
  );
}

/** Botón principal */
function PrimaryBtn({ label, onPress, disabled, icon, fullWidth }: { label: string; onPress: () => void; disabled?: boolean; icon?: string; fullWidth?: boolean }) {
  const { theme } = useSettings();
  const colors = getTheme(theme === 'dark');
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} style={[{ backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.5 : 1, flexDirection: 'row', gap: 8 }, fullWidth ? { flex: 1 } : { alignSelf: 'flex-start' }]}>
      {icon && <Text style={{ fontSize: 16 }}>{icon}</Text>}
      <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 14 }}>{label}</Text>
    </TouchableOpacity>
  );
}

/** Botón secundario */
function SecondaryBtn({ label, onPress, disabled, icon }: { label: string; onPress: () => void; disabled?: boolean; icon?: string }) {
  const { theme } = useSettings();
  const colors = getTheme(theme === 'dark');
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} style={{ borderWidth: 1.5, borderColor: colors.gray300, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.5 : 1, flexDirection: 'row', gap: 8, backgroundColor: colors.white }}>
      {icon && <Text style={{ fontSize: 16 }}>{icon}</Text>}
      <Text style={{ color: colors.gray700, fontWeight: '600', fontSize: 14 }}>{label}</Text>
    </TouchableOpacity>
  );
}

/** Botón de acción destructiva */
function DangerBtn({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const { theme } = useSettings();
  const colors = getTheme(theme === 'dark');
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} style={{ backgroundColor: colors.error + '18', borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.error + '40', opacity: disabled ? 0.5 : 1, flexDirection: 'row', gap: 6, alignItems: 'center', alignSelf: 'flex-start' }}>
      <Text style={{ fontSize: 14 }}>{ICONS.delete}</Text>
      <Text style={{ color: colors.error, fontWeight: '600', fontSize: 13 }}>{label}</Text>
    </TouchableOpacity>
  );
}

// ─── Tipos de estado de formularios (usando los ya definidos arriba) ─────────

interface AdminScreenProps {
  navigation: AppNavigation;
}

export default function AdminScreen({ navigation }: AdminScreenProps) {
  const { t, theme } = useSettings();
  const colors = getTheme(theme === 'dark');
  const { width } = useWindowDimensions();

  const [activeSection, setActiveSection] = useState<AdminSection>('routes');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [routes, setRoutes] = useState<RouteItem[]>([]);
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [buses, setBuses] = useState<AdminBusRecord[]>([]);
  const [tickets, setTickets] = useState<AdminTicketRecord[]>([]);
  const [cities, setCities] = useState<AdminCityRecord[]>([]);

  const [selectedRouteId, setSelectedRouteId] = useState<string>('');
  const [selectedRouteDetail, setSelectedRouteDetail] = useState<RouteData | null>(null);

  const [editingRouteId, setEditingRouteId] = useState<string | null>(null);
  const [editingStopId, setEditingStopId] = useState<string | null>(null);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editingBusId, setEditingBusId] = useState<string | null>(null);
  const [editingTicketId, setEditingTicketId] = useState<string | null>(null);
  const [editingCityId, setEditingCityId] = useState<string | null>(null);
  const [creatingUser, setCreatingUser] = useState(false);
  const [creatingBus, setCreatingBus] = useState(false);

  const [routeForm, setRouteForm] = useState<RouteFormState>(EMPTY_ROUTE_FORM);
  const [stopForm, setStopForm] = useState<StopFormState>(EMPTY_STOP_FORM);
  const [userForm, setUserForm] = useState<UserFormState>(EMPTY_USER_FORM);
  const [busForm, setBusForm] = useState<BusFormState>(EMPTY_BUS_FORM);
  const [ticketForm, setTicketForm] = useState<TicketFormState>(EMPTY_TICKET_FORM);
  const [cityForm, setCityForm] = useState<CityFormState>(EMPTY_CITY_FORM);

  const [pickerVisible, setPickerVisible] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<CoordinateTarget>('routeStart');

  const sections: Array<{ key: AdminSection; label: string; icon: string }> = useMemo(
    () => [
      { key: 'routes', label: 'Rutas', icon: ICONS.routes },
      { key: 'stops', label: 'Paradas', icon: ICONS.stops },
      { key: 'users', label: 'Personas', icon: ICONS.users },
      { key: 'buses', label: 'Unidades', icon: ICONS.buses },
      { key: 'tickets', label: 'Tickets', icon: ICONS.tickets },
      { key: 'cities', label: 'Ciudades', icon: ICONS.cities },
    ],
    []
  );

  const cityNameById = useMemo(() => cities.reduce<Record<string, string>>((acc, city) => { acc[city.id] = city.name; return acc; }, {}), [cities]);
  const routeLabelById = useMemo(() => routes.reduce<Record<string, string>>((acc, route) => { acc[route.id] = route.code ? `${route.code} - ${route.name}` : route.name; return acc; }, {}), [routes]);
  const routeCodes = useMemo(() => routes.map((r) => String(r.code ?? '').trim().toUpperCase()).filter(Boolean), [routes]);
  const cityIds = useMemo(() => cities.map((c) => c.id), [cities]);
  const userNameById = useMemo(() => users.reduce<Record<string, string>>((acc, u) => { acc[u.uid] = u.name || u.email || 'Usuario'; return acc; }, {}), [users]);

  // ─── Estadísticas por sección ──────────────────────────────────────────────
  const stats = useMemo(() => {
    return {
      routes: { total: routes.length, activas: routes.filter((r) => r.status === 'active').length },
      users: { total: users.length, activos: users.filter((u) => u.isActive).length, admin: users.filter((u) => u.role === 'admin').length, conductor: users.filter((u) => u.role === 'driver').length },
      buses: { total: buses.length, activos: buses.filter((b) => b.isActive).length, enRuta: buses.filter((b) => b.status === 'active').length },
      tickets: { total: tickets.length, abiertos: tickets.filter((t) => t.status === 'open').length, enProgreso: tickets.filter((t) => t.status === 'in_progress').length, resueltos: tickets.filter((t) => t.status === 'resolved').length },
      cities: { total: cities.length, activas: cities.filter((c) => c.isActive).length },
    };
  }, [routes, users, buses, tickets, cities]);

  // ─── Helpers de navegación ─────────────────────────────────────────────────
  const openPicker = (target: CoordinateTarget) => { setPickerTarget(target); setPickerVisible(true); };
  const handlePickerSelect = (coordinate: { latitude: number; longitude: number }) => {
    if (pickerTarget === 'routeStart') setRouteForm((p) => ({ ...p, startLat: String(coordinate.latitude), startLng: String(coordinate.longitude) }));
    else if (pickerTarget === 'routeMid') setRouteForm((p) => ({ ...p, midLat: String(coordinate.latitude), midLng: String(coordinate.longitude) }));
    else if (pickerTarget === 'routeEnd') setRouteForm((p) => ({ ...p, endLat: String(coordinate.latitude), endLng: String(coordinate.longitude) }));
    else if (pickerTarget === 'stop') setStopForm((p) => ({ ...p, latitude: String(coordinate.latitude), longitude: String(coordinate.longitude) }));
    else if (pickerTarget === 'bus') setBusForm((p) => ({ ...p, latitude: String(coordinate.latitude), longitude: String(coordinate.longitude) }));
    else if (pickerTarget === 'city') setCityForm((p) => ({ ...p, centerLat: String(coordinate.latitude), centerLng: String(coordinate.longitude) }));
    setPickerVisible(false);
  };

  // ─── Refresh data ──────────────────────────────────────────────────────────
  const refreshRoutes = useCallback(async () => { const data = await getAdminRoutes(); setRoutes(data); if (!selectedRouteId && data.length) setSelectedRouteId(data[0].id); }, [selectedRouteId]);
  const refreshStops = useCallback(async () => { if (!selectedRouteId) { setSelectedRouteDetail(null); return; } const detail = await getRouteDetail(selectedRouteId); setSelectedRouteDetail(detail); }, [selectedRouteId]);
  const refreshUsers = useCallback(async () => { const data = await listUsers(); setUsers(data); }, []);
  const refreshBuses = useCallback(async () => { const data = await listBuses(); setBuses(data); }, []);
  const refreshTickets = useCallback(async () => { const data = await listTickets(); setTickets(data); }, []);
  const refreshCities = useCallback(async () => { const data = await listCities(); setCities(data); }, []);
  const refreshAll = useCallback(async () => {
    setLoading(true); setLoadError(null);
    const results = await Promise.allSettled([refreshRoutes(), refreshUsers(), refreshBuses(), refreshTickets(), refreshCities()]);
    setLoading(false);
    const firstError = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (firstError) setLoadError((firstError.reason as any)?.message ?? 'No se pudieron cargar algunos datos del panel');
  }, [refreshBuses, refreshCities, refreshRoutes, refreshTickets, refreshUsers]);

  useEffect(() => { void refreshAll(); }, [refreshAll]);
  useEffect(() => { void refreshStops(); }, [refreshStops]);

  // ─── CRUD Rutas ────────────────────────────────────────────────────────────
  const resetRouteEditor = () => { setEditingRouteId(null); setRouteForm(EMPTY_ROUTE_FORM); };

  const buildRoutePayload = (): RouteUpsertInput | null => {
    if (routeForm.startLat === '' || routeForm.startLng === '' || routeForm.midLat === '' || routeForm.midLng === '' || routeForm.endLat === '' || routeForm.endLng === '') {
      Alert.alert('Coordenadas requeridas', 'Selecciona inicio, punto medio y destino desde el mapa.');
      return null;
    }
    const startLat = asNumber(routeForm.startLat); const startLng = asNumber(routeForm.startLng);
    const midLat = asNumber(routeForm.midLat); const midLng = asNumber(routeForm.midLng);
    const endLat = asNumber(routeForm.endLat); const endLng = asNumber(routeForm.endLng);
    if (!isCoordinateValid(startLat, startLng) || !isCoordinateValid(midLat, midLng) || !isCoordinateValid(endLat, endLng)) {
      Alert.alert('Coordenadas inválidas', 'Selecciona coordenadas válidas desde el mapa.');
      return null;
    }
    if (!routeForm.name.trim() || !routeForm.code.trim() || !routeForm.origin.trim() || !routeForm.destination.trim()) {
      Alert.alert('Campos requeridos', 'Completa nombre, código, origen y destino.');
      return null;
    }
    const anchorPoints = [
      { label: routeForm.origin.trim(), kind: 'start' as const, coordinates: { latitude: startLat, longitude: startLng }, order: 1 },
      { label: routeForm.midpoint.trim(), kind: 'mid' as const, coordinates: { latitude: midLat, longitude: midLng }, order: 2 },
      { label: routeForm.destination.trim(), kind: 'end' as const, coordinates: { latitude: endLat, longitude: endLng }, order: 3 },
    ];
    return {
      name: routeForm.name.trim(), code: routeForm.code.trim(), origin: routeForm.origin.trim(), midpoint: routeForm.midpoint.trim(), destination: routeForm.destination.trim(),
      frequency: routeForm.frequency.trim(), fare: routeForm.fare.trim(), color: routeForm.color.trim() || '#1976D2', status: routeForm.status, isActive: routeForm.status === 'active',
      anchorPoints,
      stops: anchorPoints.map((point, index) => ({ id: `${routeForm.code || 'route'}-stop-${index + 1}`, name: point.label, time: '--:--', coordinates: point.coordinates, isActive: true, order: index + 1 })),
    };
  };

  const updateRouteWithStops = async (detail: RouteData, nextStops: RouteStop[]) => {
    const anchorPoints = (detail.anchorPoints ?? []).map((point, index) => ({ label: point.label, kind: point.kind, coordinates: { latitude: Number(point.coordinates.latitude), longitude: Number(point.coordinates.longitude) }, order: Number(point.order ?? index + 1) }));
    await updateRoute(detail.id, { name: detail.name, code: detail.code ?? detail.id, origin: detail.startPoint, midpoint: detail.midpoint ?? '', destination: detail.endPoint, frequency: detail.frequency, fare: detail.fare, color: detail.color, status: detail.status, isActive: detail.isActive, anchorPoints, stops: nextStops.map((stop, index) => stopToInput(stop, index)) });
  };

  const handleSaveRoute = async () => { const payload = buildRoutePayload(); if (!payload) return; setSaving(true); try { if (editingRouteId) await updateRoute(editingRouteId, payload); else await createRoute(payload); resetRouteEditor(); await refreshRoutes(); if (selectedRouteId) await refreshStops(); } catch (error: any) { Alert.alert(t('common.error'), callableErrorMessage(error, 'No se pudo guardar la ruta')); } finally { setSaving(false); } };

  const handleEditRoute = async (route: RouteItem) => { setSaving(true); try { const detail = await getRouteDetail(route.id); const start = detail?.anchorPoints?.find((p) => p.kind === 'start')?.coordinates; const mid = detail?.anchorPoints?.find((p) => p.kind === 'mid')?.coordinates; const end = detail?.anchorPoints?.find((p) => p.kind === 'end')?.coordinates; setEditingRouteId(route.id); setRouteForm({ name: route.name, code: route.code ?? '', origin: route.origin, midpoint: route.midpoint ?? '', destination: route.destination, frequency: route.frequency, fare: route.fare, color: route.color ?? '#1976D2', status: route.status, startLat: String(start?.latitude ?? ''), startLng: String(start?.longitude ?? ''), midLat: String(mid?.latitude ?? ''), midLng: String(mid?.longitude ?? ''), endLat: String(end?.latitude ?? ''), endLng: String(end?.longitude ?? '') }); setActiveSection('routes'); } catch (error: any) { Alert.alert(t('common.error'), callableErrorMessage(error, 'No se pudo cargar la ruta')); } finally { setSaving(false); } };

  const handleDeleteRoute = (routeId: string) => {
    Alert.alert('Eliminar ruta', 'Esta acción eliminará la ruta y sus paradas. ¿Continuar?', [
      { text: t('common.cancel'), style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: () => { void (async () => { setSaving(true); try { await deleteRoute(routeId); if (selectedRouteId === routeId) { setSelectedRouteId(''); setSelectedRouteDetail(null); } await refreshRoutes(); } catch (error: any) { Alert.alert(t('common.error'), callableErrorMessage(error, 'No se pudo eliminar la ruta')); } finally { setSaving(false); } })(); } },
    ]);
  };

  // ─── CRUD Paradas ──────────────────────────────────────────────────────────
  const handleEditStop = (stop: RouteStop) => { setEditingStopId(stop.id); setStopForm({ id: stop.id, name: stop.name, time: stop.time, latitude: String(stop.coordinates.latitude), longitude: String(stop.coordinates.longitude), isActive: Boolean(stop.isActive ?? true), order: Number(stop.order ?? 1) }); };
  const resetStopEditor = () => { setEditingStopId(null); setStopForm(EMPTY_STOP_FORM); };

  const handleSaveStop = async () => { if (!selectedRouteDetail || !editingStopId) return; const latitude = asNumber(stopForm.latitude); const longitude = asNumber(stopForm.longitude); if (!isValidTime(stopForm.time.trim())) { Alert.alert('Hora inválida', 'La hora debe tener formato HH:MM.'); return; } if (!isCoordinateValid(latitude, longitude)) { Alert.alert('Coordenadas inválidas', 'Selecciona la coordenada desde el mapa.'); return; } setSaving(true); try { const updatedStops = (selectedRouteDetail.stops ?? []).map((stop) => stop.id !== editingStopId ? stop : { ...stop, name: stopForm.name.trim(), time: stopForm.time.trim(), coordinates: { latitude, longitude }, isActive: stopForm.isActive, order: stopForm.order }); await updateRouteWithStops(selectedRouteDetail, updatedStops); resetStopEditor(); await refreshStops(); await refreshRoutes(); } catch (error: any) { Alert.alert(t('common.error'), callableErrorMessage(error, 'No se pudo actualizar la parada')); } finally { setSaving(false); } };

  const handleDeleteStop = (stopId: string) => { if (!selectedRouteDetail) return; Alert.alert('Eliminar parada', '¿Remover esta parada de la ruta?', [
    { text: t('common.cancel'), style: 'cancel' },
    { text: 'Eliminar', style: 'destructive', onPress: () => { void (async () => { setSaving(true); try { await updateRouteWithStops(selectedRouteDetail, (selectedRouteDetail.stops ?? []).filter((s) => s.id !== stopId)); resetStopEditor(); await refreshStops(); } catch (error: any) { Alert.alert(t('common.error'), callableErrorMessage(error, 'No se pudo eliminar la parada')); } finally { setSaving(false); } })(); } },
  ]); };

  // ─── CRUD Usuarios ─────────────────────────────────────────────────────────
  const handleEditUser = (user: AdminUserRecord) => { setCreatingUser(false); setEditingUserId(user.uid); setUserForm({ email: user.email, password: '', name: user.name, role: user.role, cityId: user.cityId, isActive: user.isActive }); };
  const handleCreateUserMode = () => { setEditingUserId(null); setCreatingUser(true); setUserForm(EMPTY_USER_FORM); };

  const handleSaveUser = async () => {
    if (!userForm.name.trim()) { Alert.alert('Nombre requerido', 'Ingresa el nombre de la persona.'); return; }
    if (!userForm.cityId.trim()) { Alert.alert('Ciudad requerida', 'Selecciona una ciudad.'); return; }
    if (creatingUser) { if (!userForm.email.trim()) { Alert.alert('Correo requerido', 'Ingresa el correo electrónico.'); return; } if (!userForm.password.trim() || userForm.password.trim().length < 8) { Alert.alert('Contraseña requerida', 'Mínimo 8 caracteres.'); return; } }
    if (!creatingUser && !editingUserId) return;
    setSaving(true);
    try { if (creatingUser) await createUserAdmin({ email: userForm.email.trim(), password: userForm.password.trim(), name: userForm.name.trim(), role: userForm.role, cityId: userForm.cityId.trim(), isActive: userForm.isActive }); else await updateUserAdmin({ uid: editingUserId!, name: userForm.name.trim(), role: userForm.role, cityId: userForm.cityId.trim(), isActive: userForm.isActive }); setCreatingUser(false); setEditingUserId(null); setUserForm(EMPTY_USER_FORM); await refreshUsers(); } catch (error: any) { Alert.alert(t('common.error'), callableErrorMessage(error, 'No se pudo guardar')); } finally { setSaving(false); }
  };

  const handleDeleteUser = (uid: string) => { Alert.alert('Eliminar persona', '¿Eliminar este usuario?', [
    { text: t('common.cancel'), style: 'cancel' },
    { text: 'Eliminar', style: 'destructive', onPress: () => { void (async () => { setSaving(true); try { await deleteUserAdmin(uid); if (editingUserId === uid) { setEditingUserId(null); setUserForm(EMPTY_USER_FORM); } await refreshUsers(); } catch (error: any) { Alert.alert(t('common.error'), callableErrorMessage(error, 'No se pudo eliminar')); } finally { setSaving(false); } })(); } },
  ]); };

  // ─── CRUD Buses ────────────────────────────────────────────────────────────
  const handleEditBus = (bus: AdminBusRecord) => { setCreatingBus(false); setEditingBusId(bus.busId); setBusForm({ busId: bus.busId, busLabel: bus.busLabel, routeId: bus.routeId, cityId: bus.cityId, status: bus.status, isActive: bus.isActive, latitude: String(bus.latitude), longitude: String(bus.longitude) }); };
  const handleCreateBusMode = () => { setEditingBusId(null); setCreatingBus(true); setBusForm(EMPTY_BUS_FORM); };

  const handleSaveBus = async () => {
    const currentBusId = editingBusId || (creatingBus ? `${toSlug(busForm.busLabel || 'unidad')}-${Date.now()}` : '');
    if (!currentBusId) return;
    if (!busForm.busLabel.trim()) { Alert.alert('Nombre requerido', 'Ingresa el nombre de la unidad.'); return; }
    if (!busForm.routeId.trim()) { Alert.alert('Ruta requerida', 'Selecciona la ruta.'); return; }
    if (!busForm.cityId.trim()) { Alert.alert('Ciudad requerida', 'Selecciona la ciudad.'); return; }
    if (creatingBus && (busForm.latitude.trim() === '' || busForm.longitude.trim() === '')) { Alert.alert('Ubicación requerida', 'Selecciona la posición inicial en el mapa.'); return; }
    const latitude = asNumber(busForm.latitude); const longitude = asNumber(busForm.longitude);
    if (!isCoordinateValid(latitude, longitude)) { Alert.alert('Coordenadas inválidas', 'Selecciona coordenadas válidas desde el mapa.'); return; }
    setSaving(true);
    try { await updateBusAdmin({ busId: currentBusId, busLabel: busForm.busLabel.trim(), routeId: busForm.routeId.trim(), cityId: busForm.cityId.trim(), status: busForm.status, isActive: busForm.isActive, latitude, longitude }); setCreatingBus(false); setEditingBusId(null); setBusForm(EMPTY_BUS_FORM); await refreshBuses(); } catch (error: any) { Alert.alert(t('common.error'), callableErrorMessage(error, 'No se pudo guardar la unidad')); } finally { setSaving(false); }
  };

  const handleDeleteBus = (busId: string) => { Alert.alert('Eliminar unidad', '¿Eliminar esta unidad?', [
    { text: t('common.cancel'), style: 'cancel' },
    { text: 'Eliminar', style: 'destructive', onPress: () => { void (async () => { setSaving(true); try { await deleteBusAdmin(busId); if (editingBusId === busId) { setEditingBusId(null); setBusForm(EMPTY_BUS_FORM); } await refreshBuses(); } catch (error: any) { Alert.alert(t('common.error'), callableErrorMessage(error, 'No se pudo eliminar')); } finally { setSaving(false); } })(); } },
  ]); };

  // ─── CRUD Tickets ──────────────────────────────────────────────────────────
  const handleEditTicket = (ticket: AdminTicketRecord) => { setEditingTicketId(ticket.id); setTicketForm({ ticketId: ticket.id, assignedTo: ticket.assignedTo || '', status: ticket.status }); };
  const handleSaveTicket = async () => { if (!editingTicketId || !ticketForm.assignedTo.trim()) { Alert.alert('Campos requeridos', 'Asigna una persona y un estado al ticket.'); return; } setSaving(true); try { await assignTicket({ ticketId: editingTicketId, assignedTo: ticketForm.assignedTo.trim(), status: ticketForm.status }); setEditingTicketId(null); setTicketForm(EMPTY_TICKET_FORM); await refreshTickets(); } catch (error: any) { Alert.alert(t('common.error'), callableErrorMessage(error, 'No se pudo actualizar el ticket')); } finally { setSaving(false); } };
  const handleDeleteTicket = (ticketId: string) => { Alert.alert('Eliminar ticket', '¿Eliminar este ticket?', [
    { text: t('common.cancel'), style: 'cancel' },
    { text: 'Eliminar', style: 'destructive', onPress: () => { void (async () => { setSaving(true); try { await deleteTicketAdmin(ticketId); if (editingTicketId === ticketId) { setEditingTicketId(null); setTicketForm(EMPTY_TICKET_FORM); } await refreshTickets(); } catch (error: any) { Alert.alert(t('common.error'), callableErrorMessage(error, 'No se pudo eliminar')); } finally { setSaving(false); } })(); } },
  ]); };

  // ─── CRUD Ciudades ─────────────────────────────────────────────────────────
  const handleEditCity = (city: AdminCityRecord) => { setEditingCityId(city.id); setCityForm({ cityId: city.id, name: city.name, state: city.state, country: city.country || 'Panama', isActive: city.isActive, centerLat: String(city.center?.latitude ?? ''), centerLng: String(city.center?.longitude ?? '') }); };

  const handleSaveCity = async () => {
    const cityId = editingCityId || toSlug(cityForm.name);
    const name = cityForm.name.trim();
    if (!name) { Alert.alert('Nombre requerido', 'Ingresa el nombre de la ciudad.'); return; }
    if (!cityId) { Alert.alert('Nombre inválido', 'No se pudo generar el identificador.'); return; }
    if (cityForm.centerLat.trim() === '' || cityForm.centerLng.trim() === '') { Alert.alert('Ubicación requerida', 'Selecciona el centro en el mapa.'); return; }
    const latitude = asNumber(cityForm.centerLat); const longitude = asNumber(cityForm.centerLng);
    if (!isCoordinateValid(latitude, longitude)) { Alert.alert('Coordenadas inválidas', 'Las coordenadas no son válidas.'); return; }
    setSaving(true);
    try { const payload = { cityId, name, state: cityForm.state.trim(), country: cityForm.country.trim() || 'Panama', isActive: cityForm.isActive, center: { latitude, longitude } }; if (editingCityId) await updateCityAdmin(payload); else await createCityAdmin(payload); setEditingCityId(null); setCityForm({ ...EMPTY_CITY_FORM, cityId: '' }); void refreshCities().catch(() => undefined); } catch (error: any) { Alert.alert(t('common.error'), callableErrorMessage(error, 'No se pudo guardar la ciudad')); } finally { setSaving(false); }
  };

  const handleDeleteCity = (cityId: string) => { Alert.alert('Eliminar ciudad', '¿Eliminar esta ciudad?', [
    { text: t('common.cancel'), style: 'cancel' },
    { text: 'Eliminar', style: 'destructive', onPress: () => { void (async () => { setSaving(true); try { await deleteCityAdmin(cityId); if (editingCityId === cityId) { setEditingCityId(null); setCityForm(EMPTY_CITY_FORM); } await refreshCities(); } catch (error: any) { Alert.alert(t('common.error'), callableErrorMessage(error, 'No se pudo eliminar')); } finally { setSaving(false); } })(); } },
  ]); };

  // ─── Status helpers ────────────────────────────────────────────────────────
  const getStatusColor = (status: string) => {
    if (status === 'active' || status === 'resolved' || status === 'closed') return '#003D2D';
    if (status === 'in_progress' || status === 'limited') return '#E09F3E';
    if (status === 'inactive' || status === 'maintenance' || status === 'paused') return '#6B7280';
    if (status === 'open') return '#163C78';
    return '#737373';
  };

  const getStatusLabel = (status: string) => {
    const labels: Record<string, string> = { active: 'Activo', inactive: 'Inactivo', limited: 'Limitado', maintenance: 'Mantenimiento', paused: 'Pausado', open: 'Abierto', in_progress: 'En progreso', resolved: 'Resuelto', closed: 'Cerrado' };
    return labels[status] || status;
  };

  const getRoleLabel = (role: string) => {
    const labels: Record<string, string> = { passenger: 'Pasajero', driver: 'Conductor', admin: 'Administrador' };
    return labels[role] || role;
  };

  // ─── Render: Sidebar ───────────────────────────────────────────────────────
  const isCompact = width < 900;

  const renderSidebar = () => (
    <View style={isCompact ? { flexDirection: 'row' } : { width: 220 }}>
      <ScrollView horizontal={isCompact} showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: isCompact ? 8 : 12, gap: 6, flexDirection: 'row' }} style={{ backgroundColor: colors.white, ...(isCompact ? {} : { borderRightWidth: 1, borderRightColor: colors.gray200 }) }}>
        {sections.map((section) => {
          const isActive = activeSection === section.key;
          return (
            <TouchableOpacity key={section.key} onPress={() => setActiveSection(section.key)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, backgroundColor: isActive ? colors.primary : 'transparent', minWidth: isCompact ? 'auto' : '100%' }}>
              <Text style={{ fontSize: 18 }}>{section.icon}</Text>
              <Text style={{ fontSize: 14, fontWeight: '600', color: isActive ? '#FFFFFF' : colors.gray700 }}>{section.label}</Text>
              {!isCompact && (
                <View style={{ marginLeft: 'auto', backgroundColor: isActive ? '#FFFFFF30' : colors.gray200, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: isActive ? '#FFFFFF' : colors.gray500 }}>
                    {section.key === 'routes' ? stats.routes.total : section.key === 'users' ? stats.users.total : section.key === 'buses' ? stats.buses.total : section.key === 'tickets' ? stats.tickets.total : section.key === 'cities' ? stats.cities.total : ''}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );

  // ─── Render: Stats Cards ───────────────────────────────────────────────────
  const renderStatsCards = () => {
    const s = stats;
    if (activeSection === 'routes') return <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}><StatCard icon={ICONS.routes} label="Total" value={s.routes.total} color={colors.primary} /><StatCard icon={ICONS.check} label="Activas" value={s.routes.activas} color="#003D2D" /></View>;
    if (activeSection === 'users') return <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}><StatCard icon={ICONS.users} label="Total" value={s.users.total} color={colors.secondary} /><StatCard icon={ICONS.check} label="Activos" value={s.users.activos} color="#003D2D" /><StatCard icon="🛡️" label="Admins" value={s.users.admin} color="#E09F3E" /></View>;
    if (activeSection === 'buses') return <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}><StatCard icon={ICONS.buses} label="Total" value={s.buses.total} color={colors.accent} /><StatCard icon={ICONS.check} label="Activos" value={s.buses.activos} color="#003D2D" /><StatCard icon="🛣️" label="En ruta" value={s.buses.enRuta} color="#163C78" /></View>;
    if (activeSection === 'tickets') return <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}><StatCard icon={ICONS.tickets} label="Total" value={s.tickets.total} color={colors.secondaryLight} /><StatCard icon={ICONS.warning} label="Abiertos" value={s.tickets.abiertos} color="#163C78" /><StatCard icon="⏳" label="En progreso" value={s.tickets.enProgreso} color="#E09F3E" /></View>;
    if (activeSection === 'cities') return <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}><StatCard icon={ICONS.cities} label="Total" value={s.cities.total} color={colors.primary} /><StatCard icon={ICONS.check} label="Activas" value={s.cities.activas} color="#003D2D" /></View>;
    return null;
  };

  // ─── Render: Sección Rutas ─────────────────────────────────────────────────
  const renderRouteSection = () => (
    <View style={{ gap: 16 }}>
      <SectionCard title={editingRouteId ? 'Editar ruta' : 'Crear nueva ruta'} subtitle={editingRouteId ? 'Modifica los datos de la ruta' : 'Llena los datos para agregar una ruta al sistema'}>
        <View style={{ gap: 10 }}>
          <FormField label="Nombre" value={routeForm.name} onChangeText={(v) => setRouteForm((p) => ({ ...p, name: v }))} placeholder="Ej: Ruta Corredor Norte" />
          <FormField label="Código" value={routeForm.code} onChangeText={(v) => setRouteForm((p) => ({ ...p, code: v }))} placeholder="Ej: RN01" autoCapitalize="characters" helpText="Identificador corto de la ruta" />
          <FormField label="Origen" value={routeForm.origin} onChangeText={(v) => setRouteForm((p) => ({ ...p, origin: v }))} placeholder="Ej: David" />
          <FormField label="Punto medio" value={routeForm.midpoint} onChangeText={(v) => setRouteForm((p) => ({ ...p, midpoint: v }))} placeholder="Ej: Boquete" />
          <FormField label="Destino" value={routeForm.destination} onChangeText={(v) => setRouteForm((p) => ({ ...p, destination: v }))} placeholder="Ej: Santiago" />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <FormField label="Frecuencia" value={routeForm.frequency} onChangeText={(v) => setRouteForm((p) => ({ ...p, frequency: v }))} placeholder="Ej: Cada 15 min" />
            <FormField label="Tarifa" value={routeForm.fare} onChangeText={(v) => setRouteForm((p) => ({ ...p, fare: v }))} placeholder="Ej: 0.35" keyboardType="numeric" />
          </View>

          <Text style={{ fontSize: 13, fontWeight: '600', color: colors.gray600 }}>Ubicación en el mapa</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <SecondaryBtn label="Inicio" onPress={() => openPicker('routeStart')} icon="🟢" />
            <SecondaryBtn label="Punto medio" onPress={() => openPicker('routeMid')} icon="🟡" />
            <SecondaryBtn label="Destino" onPress={() => openPicker('routeEnd')} icon="🔴" />
          </View>
          {(routeForm.startLat || routeForm.midLat || routeForm.endLat) && (
            <View style={{ backgroundColor: colors.gray100, borderRadius: 8, padding: 8, gap: 4 }}>
              <Text style={{ fontSize: 11, color: colors.gray500 }}>🟢 Inicio: {routeForm.startLat || '-'}, {routeForm.startLng || '-'}</Text>
              <Text style={{ fontSize: 11, color: colors.gray500 }}>🟡 Medio: {routeForm.midLat || '-'}, {routeForm.midLng || '-'}</Text>
              <Text style={{ fontSize: 11, color: colors.gray500 }}>🔴 Destino: {routeForm.endLat || '-'}, {routeForm.endLng || '-'}</Text>
            </View>
          )}

          <ChipSelector title="Estado" value={routeForm.status} options={[{ value: 'active', label: 'Activa' }, { value: 'limited', label: 'Limitada' }, { value: 'maintenance', label: 'Mantenimiento' }]} onSelect={(v) => setRouteForm((p) => ({ ...p, status: v as any }))} />

          <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
            <PrimaryBtn label={saving ? 'Guardando...' : (editingRouteId ? 'Guardar cambios' : 'Crear ruta')} onPress={() => void handleSaveRoute()} disabled={saving} icon={ICONS.check} fullWidth />
            {editingRouteId && <SecondaryBtn label="Cancelar" onPress={resetRouteEditor} />}
          </View>
        </View>
      </SectionCard>

      <SectionCard title="Rutas existentes" subtitle={`${routes.length} ruta${routes.length !== 1 ? 's' : ''} registrada${routes.length !== 1 ? 's' : ''}`}>
        {routes.length === 0 && <Text style={{ fontSize: 14, color: colors.gray400, textAlign: 'center', paddingVertical: 20 }}>Aún no hay rutas creadas</Text>}
        {routes.map((route) => (
          <DataRow key={route.id} icon={ICONS.routes} title={`${route.code || 'Sin código'} — ${route.name}`} subtitle={`${route.origin} → ${route.destination}`} rightContent={<StatusBadge text={getStatusLabel(route.status)} color={getStatusColor(route.status)} />} actions={[{ icon: ICONS.edit, label: 'Editar', color: colors.primary, onPress: () => void handleEditRoute(route) }, { icon: ICONS.delete, label: 'Eliminar', color: colors.error, onPress: () => handleDeleteRoute(route.id) }]} />
        ))}
      </SectionCard>
    </View>
  );

  // ─── Render: Sección Paradas ───────────────────────────────────────────────
  const renderStopsSection = () => (
    <View style={{ gap: 16 }}>
      <SectionCard title="Seleccionar ruta" subtitle="Elige la ruta para ver y editar sus paradas">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {routes.map((route) => (
            <TouchableOpacity key={route.id} onPress={() => setSelectedRouteId(route.id)} style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1.5, borderColor: selectedRouteId === route.id ? colors.primary : colors.gray300, backgroundColor: selectedRouteId === route.id ? colors.primary : colors.white }}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: selectedRouteId === route.id ? '#FFFFFF' : colors.gray700 }}>{route.code || route.id}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </SectionCard>

      {selectedRouteDetail && (
        <>
          {editingStopId && (
            <SectionCard title="Editar parada" subtitle="Modifica los datos de la parada">
              <View style={{ gap: 10 }}>
                <FormField label="Nombre" value={stopForm.name} onChangeText={(v) => setStopForm((p) => ({ ...p, name: v }))} placeholder="Ej: Parade El Dorado" />
                <FormField label="Hora" value={stopForm.time} onChangeText={(v) => setStopForm((p) => ({ ...p, time: v }))} placeholder="HH:MM" helpText="Formato 24 horas" />
                <SecondaryBtn label="Seleccionar en mapa" onPress={() => openPicker('stop')} icon={ICONS.map} />
                {(stopForm.latitude || stopForm.longitude) && <Text style={{ fontSize: 12, color: colors.gray500 }}>📍 {stopForm.latitude}, {stopForm.longitude}</Text>}
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <PrimaryBtn label="Guardar parada" onPress={() => void handleSaveStop()} disabled={saving} icon={ICONS.check} fullWidth />
                  <SecondaryBtn label="Cancelar" onPress={resetStopEditor} />
                </View>
              </View>
            </SectionCard>
          )}

          <SectionCard title="Paradas de la ruta" subtitle={`${(selectedRouteDetail.stops ?? []).length} parada${(selectedRouteDetail.stops ?? []).length !== 1 ? 's' : ''}`}>
            {(selectedRouteDetail.stops ?? []).length === 0 && <Text style={{ fontSize: 14, color: colors.gray400, textAlign: 'center', paddingVertical: 20 }}>Sin paradas registradas</Text>}
            {(selectedRouteDetail.stops ?? []).map((stop) => (
              <DataRow key={stop.id} icon={ICONS.stops} title={stop.name} subtitle={`🕐 ${stop.time} · 📍 ${stop.coordinates.latitude}, ${stop.coordinates.longitude}`} rightContent={<StatusBadge text={stop.isActive ? 'Activa' : 'Inactiva'} color={stop.isActive ? '#003D2D' : '#6B7280'} />} actions={[{ icon: ICONS.edit, label: 'Editar', color: colors.primary, onPress: () => handleEditStop(stop) }, { icon: ICONS.delete, label: 'Eliminar', color: colors.error, onPress: () => handleDeleteStop(stop.id) }]} />
            ))}
          </SectionCard>
        </>
      )}
    </View>
  );

  // ─── Render: Sección Usuarios ──────────────────────────────────────────────
  const renderUsersSection = () => (
    <View style={{ gap: 16 }}>
      {(editingUserId || creatingUser) && (
        <SectionCard title={creatingUser ? 'Crear persona nueva' : 'Editar persona'} subtitle={creatingUser ? 'Agrega un nuevo usuario al sistema' : 'Modifica los datos del usuario'}>
          <View style={{ gap: 10 }}>
            {creatingUser && (
              <>
                <FormField label="Correo electrónico" value={userForm.email} onChangeText={(v) => setUserForm((p) => ({ ...p, email: v }))} placeholder="correo@ejemplo.com" keyboardType="email-address" autoCapitalize="none" helpText="Se usará para iniciar sesión" />
                <FormField label="Contraseña temporal" value={userForm.password} onChangeText={(v) => setUserForm((p) => ({ ...p, password: v }))} placeholder="Mínimo 8 caracteres" secureTextEntry helpText="El usuario deberá cambiarla al entrar" />
              </>
            )}
            <FormField label="Nombre completo" value={userForm.name} onChangeText={(v) => setUserForm((p) => ({ ...p, name: v }))} placeholder="Ej: María López" />
            <ChipSelector title="Rol" value={userForm.role} options={[{ value: 'passenger', label: 'Pasajero' }, { value: 'driver', label: 'Conductor' }, { value: 'admin', label: 'Administrador' }]} onSelect={(v) => setUserForm((p) => ({ ...p, role: v as AdminRole }))} />
            <ChipSelector title="Ciudad" value={userForm.cityId} options={cities.map((c) => ({ value: c.id, label: c.name }))} onSelect={(v) => setUserForm((p) => ({ ...p, cityId: v }))} />
            <TouchableOpacity onPress={() => setUserForm((p) => ({ ...p, isActive: !p.isActive }))} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 10, backgroundColor: userForm.isActive ? '#003D2D18' : colors.gray100, borderWidth: 1, borderColor: userForm.isActive ? '#003D2D40' : colors.gray300 }}>
              <Text style={{ fontSize: 18 }}>{userForm.isActive ? '✅' : '⏸️'}</Text>
              <Text style={{ fontSize: 14, fontWeight: '600', color: userForm.isActive ? '#003D2D' : colors.gray500 }}>{userForm.isActive ? 'Activo' : 'Inactivo'}</Text>
            </TouchableOpacity>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <PrimaryBtn label={creatingUser ? 'Crear usuario' : 'Guardar cambios'} onPress={() => void handleSaveUser()} disabled={saving} icon={ICONS.check} fullWidth />
              <SecondaryBtn label="Cancelar" onPress={() => { setEditingUserId(null); setCreatingUser(false); setUserForm(EMPTY_USER_FORM); }} />
            </View>
          </View>
        </SectionCard>
      )}

      {!editingUserId && !creatingUser && (
        <PrimaryBtn label="Crear persona nueva" onPress={handleCreateUserMode} icon={ICONS.add} fullWidth />
      )}

      <SectionCard title="Personas registradas" subtitle={`${users.length} usuario${users.length !== 1 ? 's' : ''} en el sistema`}>
        {users.length === 0 && <Text style={{ fontSize: 14, color: colors.gray400, textAlign: 'center', paddingVertical: 20 }}>Aún no hay usuarios</Text>}
        {users.map((user) => (
          <DataRow key={user.uid} icon={ICONS.users} title={user.name || 'Sin nombre'} subtitle={`${user.email || 'Sin email'} · ${getRoleLabel(user.role)} · ${cityNameById[user.cityId] || 'Sin ciudad'}`} rightContent={<StatusBadge text={user.isActive ? 'Activo' : 'Inactivo'} color={user.isActive ? '#003D2D' : '#6B7280'} />} actions={[{ icon: ICONS.edit, label: 'Editar', color: colors.primary, onPress: () => handleEditUser(user) }, { icon: ICONS.delete, label: 'Eliminar', color: colors.error, onPress: () => handleDeleteUser(user.uid) }]} />
        ))}
      </SectionCard>
    </View>
  );

  // ─── Render: Sección Buses ─────────────────────────────────────────────────
  const renderBusesSection = () => (
    <View style={{ gap: 16 }}>
      {(editingBusId || creatingBus) && (
        <SectionCard title={creatingBus ? 'Agregar unidad' : 'Editar unidad'} subtitle={creatingBus ? 'Registra una nueva unidad al sistema' : 'Modifica los datos de la unidad'}>
          <View style={{ gap: 10 }}>
            <FormField label="Nombre de la unidad" value={busForm.busLabel} onChangeText={(v) => setBusForm((p) => ({ ...p, busLabel: v }))} placeholder="Ej: Unidad 01" />
            <ChipSelector title="Ruta asignada" value={busForm.routeId} options={routes.map((r) => ({ value: r.id, label: r.code ? `${r.code} — ${r.name}` : r.name }))} onSelect={(v) => setBusForm((p) => ({ ...p, routeId: v }))} />
            <ChipSelector title="Ciudad" value={busForm.cityId} options={cities.map((c) => ({ value: c.id, label: c.name }))} onSelect={(v) => setBusForm((p) => ({ ...p, cityId: v }))} />
            <ChipSelector title="Estado" value={busForm.status} options={[{ value: 'active', label: 'En ruta' }, { value: 'inactive', label: 'Inactivo' }, { value: 'paused', label: 'Pausado' }]} onSelect={(v) => setBusForm((p) => ({ ...p, status: v as BusStatus }))} />
            <SecondaryBtn label="Seleccionar ubicación" onPress={() => openPicker('bus')} icon={ICONS.map} />
            {(busForm.latitude || busForm.longitude) && <Text style={{ fontSize: 12, color: colors.gray500 }}>📍 {busForm.latitude}, {busForm.longitude}</Text>}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <PrimaryBtn label={creatingBus ? 'Crear unidad' : 'Guardar cambios'} onPress={() => void handleSaveBus()} disabled={saving} icon={ICONS.check} fullWidth />
              <SecondaryBtn label="Cancelar" onPress={() => { setEditingBusId(null); setCreatingBus(false); setBusForm(EMPTY_BUS_FORM); }} />
            </View>
          </View>
        </SectionCard>
      )}

      {!editingBusId && !creatingBus && (
        <PrimaryBtn label="Agregar unidad" onPress={handleCreateBusMode} icon={ICONS.add} fullWidth />
      )}

      <SectionCard title="Unidades registradas" subtitle={`${buses.length} unidad${buses.length !== 1 ? 'es' : ''}`}>
        {buses.length === 0 && <Text style={{ fontSize: 14, color: colors.gray400, textAlign: 'center', paddingVertical: 20 }}>Aún no hay unidades</Text>}
        {buses.map((bus) => (
          <DataRow key={bus.id} icon={ICONS.buses} title={bus.busLabel || bus.busId} subtitle={`${routeLabelById[bus.routeId] || 'Sin ruta'} · ${cityNameById[bus.cityId] || 'Sin ciudad'}`} rightContent={<StatusBadge text={getStatusLabel(bus.status)} color={getStatusColor(bus.status)} />} actions={[{ icon: ICONS.edit, label: 'Editar', color: colors.primary, onPress: () => handleEditBus(bus) }, { icon: ICONS.delete, label: 'Eliminar', color: colors.error, onPress: () => handleDeleteBus(bus.busId) }]} />
        ))}
      </SectionCard>
    </View>
  );

  // ─── Render: Sección Tickets ───────────────────────────────────────────────
  const renderTicketsSection = () => (
    <View style={{ gap: 16 }}>
      {editingTicketId && (
        <SectionCard title="Gestionar ticket" subtitle="Asigna responsable y actualiza el estado">
          <View style={{ gap: 10 }}>
            <ChipSelector title="Asignar a" value={ticketForm.assignedTo} options={users.map((u) => ({ value: u.uid, label: u.name || u.email || 'Usuario' }))} onSelect={(v) => setTicketForm((p) => ({ ...p, assignedTo: v }))} />
            <ChipSelector title="Estado" value={ticketForm.status} options={[{ value: 'open', label: 'Abierto' }, { value: 'in_progress', label: 'En progreso' }, { value: 'resolved', label: 'Resuelto' }, { value: 'closed', label: 'Cerrado' }]} onSelect={(v) => setTicketForm((p) => ({ ...p, status: v as TicketStatus }))} />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <PrimaryBtn label="Guardar" onPress={() => void handleSaveTicket()} disabled={saving} icon={ICONS.check} fullWidth />
              <SecondaryBtn label="Cancelar" onPress={() => { setEditingTicketId(null); setTicketForm(EMPTY_TICKET_FORM); }} />
            </View>
          </View>
        </SectionCard>
      )}

      <SectionCard title="Tickets" subtitle={`${tickets.length} ticket${tickets.length !== 1 ? 's' : ''} registrado${tickets.length !== 1 ? 's' : ''}`}>
        {tickets.length === 0 && <Text style={{ fontSize: 14, color: colors.gray400, textAlign: 'center', paddingVertical: 20 }}>No hay tickets</Text>}
        {tickets.map((ticket) => (
          <DataRow key={ticket.id} icon={ICONS.tickets} title={ticket.subject} subtitle={`Prioridad: ${ticket.priority} · ${userNameById[ticket.assignedTo] || 'Sin asignar'}`} rightContent={<StatusBadge text={getStatusLabel(ticket.status)} color={getStatusColor(ticket.status)} />} actions={[{ icon: ICONS.edit, label: 'Editar', color: colors.primary, onPress: () => handleEditTicket(ticket) }, { icon: ICONS.delete, label: 'Eliminar', color: colors.error, onPress: () => handleDeleteTicket(ticket.id) }]} />
        ))}
      </SectionCard>
    </View>
  );

  // ─── Render: Sección Ciudades ──────────────────────────────────────────────
  const renderCitiesSection = () => (
    <View style={{ gap: 16 }}>
      <SectionCard title={editingCityId ? 'Editar ciudad' : 'Agregar ciudad'} subtitle={editingCityId ? `ID: ${editingCityId}` : 'Registra una nueva ciudad al sistema'}>
        <View style={{ gap: 10 }}>
          <FormField label="Nombre" value={cityForm.name} onChangeText={(v) => setCityForm((p) => ({ ...p, name: v }))} placeholder="Ej: Ciudad de Panamá" />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <FormField label="Provincia" value={cityForm.state} onChangeText={(v) => setCityForm((p) => ({ ...p, state: v }))} placeholder="Ej: Chiriquí" />
            <FormField label="País" value={cityForm.country} onChangeText={(v) => setCityForm((p) => ({ ...p, country: v }))} placeholder="Ej: Panamá" />
          </View>
          <SecondaryBtn label="Seleccionar centro en mapa" onPress={() => openPicker('city')} icon={ICONS.map} />
          {(cityForm.centerLat || cityForm.centerLng) && <Text style={{ fontSize: 12, color: colors.gray500 }}>📍 {cityForm.centerLat}, {cityForm.centerLng}</Text>}
          <TouchableOpacity onPress={() => setCityForm((p) => ({ ...p, isActive: !p.isActive }))} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 10, backgroundColor: cityForm.isActive ? '#003D2D18' : colors.gray100, borderWidth: 1, borderColor: cityForm.isActive ? '#003D2D40' : colors.gray300 }}>
            <Text style={{ fontSize: 18 }}>{cityForm.isActive ? '✅' : '⏸️'}</Text>
            <Text style={{ fontSize: 14, fontWeight: '600', color: cityForm.isActive ? '#003D2D' : colors.gray500 }}>{cityForm.isActive ? 'Activa' : 'Inactiva'}</Text>
          </TouchableOpacity>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <PrimaryBtn label={editingCityId ? 'Guardar cambios' : 'Crear ciudad'} onPress={() => void handleSaveCity()} disabled={saving} icon={ICONS.check} fullWidth />
            <SecondaryBtn label="Cancelar" onPress={() => { setEditingCityId(null); setCityForm(EMPTY_CITY_FORM); }} />
          </View>
        </View>
      </SectionCard>

      <SectionCard title="Ciudades registradas" subtitle={`${cities.length} ciudad${cities.length !== 1 ? 'es' : ''}`}>
        {cities.length === 0 && <Text style={{ fontSize: 14, color: colors.gray400, textAlign: 'center', paddingVertical: 20 }}>Aún no hay ciudades</Text>}
        {cities.map((city) => (
          <DataRow key={city.id} icon={ICONS.cities} title={city.name} subtitle={`${city.state || '-'} · 📍 ${city.center?.latitude ?? '-'}, ${city.center?.longitude ?? '-'}`} rightContent={<StatusBadge text={city.isActive ? 'Activa' : 'Inactiva'} color={city.isActive ? '#003D2D' : '#6B7280'} />} actions={[{ icon: ICONS.edit, label: 'Editar', color: colors.primary, onPress: () => handleEditCity(city) }, { icon: ICONS.delete, label: 'Eliminar', color: colors.error, onPress: () => handleDeleteCity(city.id) }]} />
        ))}
      </SectionCard>
    </View>
  );

  // ─── Render: Contenido de la sección activa ────────────────────────────────
  const renderSectionContent = () => {
    if (activeSection === 'routes') return renderRouteSection();
    if (activeSection === 'stops') return renderStopsSection();
    if (activeSection === 'users') return renderUsersSection();
    if (activeSection === 'buses') return renderBusesSection();
    if (activeSection === 'tickets') return renderTicketsSection();
    return renderCitiesSection();
  };

  // ─── Import / Export ───────────────────────────────────────────────────────
  const getImportSection = (section: AdminSection): AdminImportSection | null => {
    if (section === 'routes' || section === 'stops' || section === 'users' || section === 'buses' || section === 'cities') return section;
    return null;
  };

  const handleImportRows = async (section: AdminImportSection, rows: ParsedExcelRow[]): Promise<AdminBatchImportResponse> => {
    const response = await batchImportAdmin({ section, mode: 'upsert', rows });
    const summary = response?.summary;
    const summaryMessage = summary ? `Procesadas: ${summary.totalRows}\nCreadas: ${summary.createdCount}\nActualizadas: ${summary.updatedCount}\nErrores: ${summary.errorCount}` : 'Importación finalizada.';
    Alert.alert('Resultado de importación', summaryMessage);
    if (section === 'routes') { await refreshRoutes(); await refreshStops(); return response; }
    if (section === 'stops') { await refreshStops(); return response; }
    if (section === 'users') { await refreshUsers(); return response; }
    if (section === 'buses') { await refreshBuses(); return response; }
    await refreshCities(); return response;
  };

  // ─── Layout principal ──────────────────────────────────────────────────────
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.gray100 }}>
      {/* Header */}
      <View style={{ padding: 16, backgroundColor: colors.white, borderBottomWidth: 1, borderBottomColor: colors.gray200 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity onPress={() => (navigation.goBack ? navigation.goBack() : navigation.navigate('home'))} style={{ padding: 8, borderRadius: 10, backgroundColor: colors.gray100 }}>
            <Text style={{ fontSize: 20, color: colors.primary }}>{ICONS.back}</Text>
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 20, fontWeight: '700', color: colors.gray800 }}>Panel de Control</Text>
            <Text style={{ fontSize: 13, color: colors.gray500 }}>Gestiona rutas, unidades, personas y más</Text>
          </View>
          <TouchableOpacity onPress={() => void refreshAll()} style={{ padding: 10, borderRadius: 10, backgroundColor: colors.primary }}>
            <Text style={{ fontSize: 16 }}>{ICONS.refresh}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Error banner */}
      {loadError && (
        <View style={{ marginHorizontal: 16, marginTop: 12, borderRadius: 12, backgroundColor: '#FDECEC', padding: 12, borderWidth: 1, borderColor: '#F3C6C2' }}>
          <Text style={{ color: '#B3261E', fontWeight: '700', marginBottom: 4 }}>⚠️ Error al cargar datos</Text>
          <Text style={{ color: '#7A1F19', fontSize: 13, marginBottom: 8 }}>{loadError}</Text>
          <TouchableOpacity onPress={() => void refreshAll()} style={{ backgroundColor: colors.primary, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 16, alignSelf: 'flex-start' }}>
            <Text style={{ color: '#FFFFFF', fontWeight: '600', fontSize: 13 }}>Intentar de nuevo</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Loading */}
      {loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={{ marginTop: 12, color: colors.gray500, fontSize: 14 }}>Cargando datos...</Text>
        </View>
      ) : (
        <View style={{ flex: 1, flexDirection: isCompact ? 'column' : 'row' }}>
          {/* Sidebar */}
          {renderSidebar()}

          {/* Main content */}
          <ScrollView refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refreshAll()} tintColor={colors.primary} />} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
            {/* Stats cards */}
            {renderStatsCards()}

            {/* Import panel (for sections that support it) */}
            {getImportSection(activeSection) && (
              <AdminExcelImportPanel colors={colors} section={getImportSection(activeSection)!} disabled={activeSection === 'tickets'} referenceData={{ routeCodes, cityIds }} onImportRows={handleImportRows} />
            )}

            {/* Section content */}
            {renderSectionContent()}
          </ScrollView>
        </View>
      )}

      {/* Map picker modal */}
      <CoordinatePickerMap visible={pickerVisible} title="Seleccionar ubicación" onClose={() => setPickerVisible(false)} onSelect={handlePickerSelect} />
    </SafeAreaView>
  );
}
