import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, TouchableOpacity, View } from 'react-native';

import { CommonStyles, getTheme } from '../../../styles/colors';
import { AdminBatchImportResponse } from '../../../services/adminApi';
import {
  ADMIN_IMPORT_SCHEMAS,
  ADMIN_IMPORT_SECTION_LABELS,
  AdminImportSection,
  ParsedExcelPayload,
  ParsedExcelRow,
} from '../import/excelSchemas';
import { downloadAdminTemplate, downloadImportReport, pickAndParseAdminExcel } from '../import/excelTools';

// Iconos para el panel de importación
const ICONS = {
  download: '📥',
  upload: '📤',
  file: '📄',
  check: '✅',
  warning: '⚠️',
  info: 'ℹ️',
  export: '📊',
  template: '📋',
};

interface ImportReferenceData {
  routeCodes: string[];
  cityIds: string[];
}

interface AdminExcelImportPanelProps {
  colors: ReturnType<typeof getTheme>;
  section: AdminImportSection;
  disabled?: boolean;
  disabledReason?: string;
  referenceData?: ImportReferenceData;
  onImportRows: (section: AdminImportSection, rows: ParsedExcelRow[]) => Promise<AdminBatchImportResponse>;
}

/** Tarjeta contenedora simple */
function Card({ title, subtitle, children, style }: { title: string; subtitle?: string; children: React.ReactNode; style?: any }) {
  return (
    <View style={[{ backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8, elevation: 3 }, style]}>
      <Text style={{ fontSize: 16, fontWeight: '700', color: '#262626', marginBottom: subtitle ? 4 : 10 }}>{title}</Text>
      {subtitle && <Text style={{ fontSize: 13, color: '#737373', marginBottom: 12 }}>{subtitle}</Text>}
      {children}
    </View>
  );
}

/** Botón de acción */
function ActionBtn({ label, onPress, disabled, icon, variant = 'primary' }: { label: string; onPress: () => void; disabled?: boolean; icon?: string; variant?: 'primary' | 'secondary' | 'success' }) {
  const colors = getTheme(false);
  const bgColors = { primary: colors.primary, secondary: colors.white, success: '#003D2D' };
  const textColors = { primary: '#FFFFFF', secondary: colors.gray700, success: '#FFFFFF' };
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: bgColors[variant], borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16, borderWidth: variant === 'secondary' ? 1.5 : 0, borderColor: variant === 'secondary' ? colors.gray300 : 'transparent', opacity: disabled ? 0.5 : 1 }}>
      {icon && <Text style={{ fontSize: 16 }}>{icon}</Text>}
      <Text style={{ color: textColors[variant], fontWeight: '600', fontSize: 13 }}>{label}</Text>
    </TouchableOpacity>
  );
}

export default function AdminExcelImportPanel({
  colors,
  section,
  disabled = false,
  disabledReason,
  referenceData,
  onImportRows,
}: AdminExcelImportPanelProps) {
  const [isSelecting, setIsSelecting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [parsedExcel, setParsedExcel] = useState<ParsedExcelPayload | null>(null);
  const [lastImportResponse, setLastImportResponse] = useState<AdminBatchImportResponse | null>(null);

  const schema = useMemo(() => ADMIN_IMPORT_SCHEMAS[section], [section]);
  const sectionLabel = ADMIN_IMPORT_SECTION_LABELS[section];

  const buildCrossValidationErrors = (rows: ParsedExcelRow[]) => {
    const errors: Array<{ rowNumber: number; message: string }> = [];
    const routeCodesSet = new Set((referenceData?.routeCodes || []).map((value) => value.trim().toUpperCase()));
    const cityIdsSet = new Set((referenceData?.cityIds || []).map((value) => value.trim()));

    rows.forEach((row, index) => {
      const rowNumber = index + 2;
      if (section === 'stops') {
        const routeCode = String(row.routeCode ?? '').trim().toUpperCase();
        if (!routeCode || !routeCodesSet.has(routeCode)) errors.push({ rowNumber, message: `La ruta "${routeCode || '(vacío)'}" no existe` });
      }
      if (section === 'buses') {
        const routeCode = String(row.routeCode ?? '').trim().toUpperCase();
        const cityId = String(row.cityId ?? '').trim();
        if (!routeCode || !routeCodesSet.has(routeCode)) errors.push({ rowNumber, message: `La ruta "${routeCode || '(vacío)'}" no existe` });
        if (!cityId || !cityIdsSet.has(cityId)) errors.push({ rowNumber, message: `La ciudad "${cityId || '(vacío)'}" no existe` });
      }
      if (section === 'users') {
        const cityId = String(row.cityId ?? '').trim();
        if (!cityId || !cityIdsSet.has(cityId)) errors.push({ rowNumber, message: `La ciudad "${cityId || '(vacío)'}" no existe` });
      }
    });
    return errors;
  };

  const handleDownloadTemplate = async () => {
    try { await downloadAdminTemplate(section); } catch { Alert.alert('Error', `No se pudo descargar la plantilla de ${sectionLabel}.`); }
  };

  const handleSelectExcel = async () => {
    if (disabled) { if (disabledReason) Alert.alert('Acción no disponible', disabledReason); return; }
    setIsSelecting(true);
    try {
      const parsed = await pickAndParseAdminExcel(section);
      if (!parsed) return;
      setParsedExcel(parsed);
    } catch { Alert.alert('Error', 'No se pudo leer el archivo seleccionado.'); } finally { setIsSelecting(false); }
  };

  const handleValidateAndImport = async () => {
    if (disabled) { if (disabledReason) Alert.alert('Acción no disponible', disabledReason); return; }
    if (!parsedExcel) { Alert.alert('Archivo requerido', 'Selecciona un archivo Excel antes de continuar.'); return; }
    if (parsedExcel.missingColumns.length > 0) { Alert.alert('Columnas faltantes', `Faltan: ${parsedExcel.missingColumns.join(', ')}`); return; }
    if (parsedExcel.errors.length > 0) {
      const firstErrors = parsedExcel.errors.slice(0, 5).map((e) => `Fila ${e.rowNumber}: ${e.message}`).join('\n');
      Alert.alert('Errores encontrados', `${firstErrors}${parsedExcel.errors.length > 5 ? '\n...' : ''}\n\nCorrige los errores en tu archivo y vuelve a intentarlo.`);
      return;
    }
    const crossErrors = buildCrossValidationErrors(parsedExcel.rows);
    if (crossErrors.length > 0) {
      const firstCrossErrors = crossErrors.slice(0, 5).map((e) => `Fila ${e.rowNumber}: ${e.message}`).join('\n');
      Alert.alert('Errores de validación', `${firstCrossErrors}${crossErrors.length > 5 ? '\n...' : ''}`);
      return;
    }
    setIsImporting(true);
    try {
      const response = await onImportRows(section, parsedExcel.rows);
      setLastImportResponse(response);
      setParsedExcel(null);
    } catch { Alert.alert('Error', 'No se pudo completar la carga.'); } finally { setIsImporting(false); }
  };

  const handleDownloadReport = async () => {
    if (!lastImportResponse?.results?.length) { Alert.alert('Sin datos', 'No hay resultados para exportar.'); return; }
    try { await downloadImportReport(section, lastImportResponse.results); } catch { Alert.alert('Error', 'No se pudo descargar el reporte.'); }
  };

  const hasErrors = parsedExcel && (parsedExcel.errors.length > 0 || parsedExcel.missingColumns.length > 0);
  const crossErrors = parsedExcel ? buildCrossValidationErrors(parsedExcel.rows) : [];
  const isReadyToImport = parsedExcel && !hasErrors && crossErrors.length === 0;

  return (
    <View style={{ gap: 12 }}>
      {/* Header del panel */}
      <Card title={`Cargar ${sectionLabel.toLowerCase()} en masa`} subtitle="Sube varios registros a la vez usando un archivo Excel">
        {/* Paso 1: Descargar plantilla */}
        <View style={{ backgroundColor: '#F0F9FF', borderRadius: 12, padding: 14, gap: 8, borderWidth: 1, borderColor: '#BAE6FD' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ fontSize: 18 }}>{ICONS.template}</Text>
            <Text style={{ fontSize: 14, fontWeight: '700', color: '#0C4A6E' }}>Paso 1: Descargar la plantilla</Text>
          </View>
          <Text style={{ fontSize: 13, color: '#0E3C66' }}>Usa la plantilla oficial para que el archivo tenga el formato correcto.</Text>
          <ActionBtn label="Descargar plantilla" onPress={() => void handleDownloadTemplate()} icon={ICONS.download} variant="secondary" />
        </View>

        {/* Paso 2: Columnas requeridas */}
        <View style={{ backgroundColor: colors.gray100, borderRadius: 12, padding: 14, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ fontSize: 18 }}>{ICONS.info}</Text>
            <Text style={{ fontSize: 14, fontWeight: '700', color: colors.gray800 }}>Columnas del archivo</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {schema.map((column) => (
              <View key={column.key} style={{ width: 140, backgroundColor: '#FFFFFF', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: colors.gray200 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.gray800 }}>{column.label} {column.required && <Text style={{ color: colors.error }}>*</Text>}</Text>
                <Text style={{ fontSize: 11, color: colors.gray500, marginTop: 2 }}>{column.key}</Text>
                <Text style={{ fontSize: 11, color: colors.gray400, marginTop: 4 }}>Ej: {column.example}</Text>
              </View>
            ))}
          </ScrollView>
        </View>

        {/* Paso 3: Seleccionar archivo */}
        <View style={{ backgroundColor: parsedExcel ? '#F0FDF4' : colors.gray100, borderRadius: 12, padding: 14, gap: 8, borderWidth: 1, borderColor: parsedExcel ? '#BBF7D0' : colors.gray200 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ fontSize: 18 }}>{ICONS.file}</Text>
            <Text style={{ fontSize: 14, fontWeight: '700', color: parsedExcel ? '#166534' : colors.gray800 }}>Paso 2: Seleccionar archivo</Text>
          </View>

          {parsedExcel ? (
            <View style={{ backgroundColor: '#FFFFFF', borderRadius: 10, padding: 12, gap: 6, borderWidth: 1, borderColor: '#BBF7D0' }}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: colors.gray800 }}>✅ {parsedExcel.fileName}</Text>
              <Text style={{ fontSize: 13, color: colors.gray600 }}>{parsedExcel.rows.length} fila{parsedExcel.rows.length !== 1 ? 's' : ''} detectada{parsedExcel.rows.length !== 1 ? 's' : ''}</Text>
            </View>
          ) : (
            <ActionBtn label="Seleccionar archivo Excel" onPress={() => void handleSelectExcel()} icon={ICONS.upload} variant="secondary" />
          )}
        </View>

        {/* Errores de validación */}
        {hasErrors && (
          <View style={{ backgroundColor: '#FEF2F2', borderRadius: 12, padding: 14, gap: 8, borderWidth: 1, borderColor: '#FECACA' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ fontSize: 18 }}>{ICONS.warning}</Text>
              <Text style={{ fontSize: 14, fontWeight: '700', color: '#991B1B' }}>Errores encontrados</Text>
            </View>
            {parsedExcel.missingColumns.length > 0 && (
              <Text style={{ fontSize: 13, color: '#991B1B' }}>Columnas faltantes: {parsedExcel.missingColumns.join(', ')}</Text>
            )}
            {parsedExcel.errors.length > 0 && (
              <Text style={{ fontSize: 13, color: '#991B1B' }}>{parsedExcel.errors.length} error{parsedExcel.errors.length !== 1 ? 'es' : ''} de validación</Text>
            )}
          </View>
        )}

        {crossErrors.length > 0 && (
          <View style={{ backgroundColor: '#FEF2F2', borderRadius: 12, padding: 14, gap: 8, borderWidth: 1, borderColor: '#FECACA' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ fontSize: 18 }}>{ICONS.warning}</Text>
              <Text style={{ fontSize: 14, fontWeight: '700', color: '#991B1B' }}>Datos no encontrados</Text>
            </View>
            <Text style={{ fontSize: 13, color: '#991B1B' }}>{crossErrors.length} fila{crossErrors.length !== 1 ? 's' : ''} con referencias inexistentes</Text>
          </View>
        )}

        {/* Paso 4: Importar */}
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <TouchableOpacity
            onPress={() => void handleValidateAndImport()}
            disabled={isImporting || disabled || !isReadyToImport}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 20, opacity: (isImporting || disabled || !isReadyToImport) ? 0.5 : 1 }}
          >
            {isImporting ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Text style={{ fontSize: 16 }}>{ICONS.check}</Text>
                <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 14 }}>Validar y cargar</Text>
              </>
            )}
          </TouchableOpacity>

          {!parsedExcel && !isSelecting && (
            <ActionBtn label="Seleccionar archivo" onPress={() => void handleSelectExcel()} icon={ICONS.upload} variant="secondary" />
          )}
        </View>

        {disabled && disabledReason && <Text style={{ fontSize: 12, color: colors.error, marginTop: 4 }}>{disabledReason}</Text>}
      </Card>

      {/* Resumen de importación exitosa */}
      {lastImportResponse?.summary && (
        <Card title="Resultado de la carga" subtitle={`Sesión: ${lastImportResponse.importSessionId || 'N/A'}`}>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
            <View style={{ flex: 1, backgroundColor: '#F0F9FF', borderRadius: 10, padding: 10, alignItems: 'center' }}>
              <Text style={{ fontSize: 22, fontWeight: '700', color: '#0C4A6E' }}>{lastImportResponse.summary.totalRows}</Text>
              <Text style={{ fontSize: 11, color: '#0369A1' }}>Total</Text>
            </View>
            <View style={{ flex: 1, backgroundColor: '#F0FDF4', borderRadius: 10, padding: 10, alignItems: 'center' }}>
              <Text style={{ fontSize: 22, fontWeight: '700', color: '#166534' }}>{lastImportResponse.summary.successCount}</Text>
              <Text style={{ fontSize: 11, color: '#15803D' }}>Exitosos</Text>
            </View>
            <View style={{ flex: 1, backgroundColor: '#FEF2F2', borderRadius: 10, padding: 10, alignItems: 'center' }}>
              <Text style={{ fontSize: 22, fontWeight: '700', color: '#991B1B' }}>{lastImportResponse.summary.errorCount}</Text>
              <Text style={{ fontSize: 11, color: '#991B1B' }}>Errores</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1, backgroundColor: colors.gray100, borderRadius: 10, padding: 10, alignItems: 'center' }}>
              <Text style={{ fontSize: 20, fontWeight: '700', color: colors.primary }}>+{lastImportResponse.summary.createdCount}</Text>
              <Text style={{ fontSize: 11, color: colors.gray500 }}>Nuevos</Text>
            </View>
            <View style={{ flex: 1, backgroundColor: colors.gray100, borderRadius: 10, padding: 10, alignItems: 'center' }}>
              <Text style={{ fontSize: 20, fontWeight: '700', color: colors.secondary }}>~{lastImportResponse.summary.updatedCount}</Text>
              <Text style={{ fontSize: 11, color: colors.gray500 }}>Actualizados</Text>
            </View>
          </View>

          {lastImportResponse.results && lastImportResponse.results.length > 0 && (
            <View style={{ marginTop: 12, gap: 6 }}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: colors.gray700 }}>Detalle por fila (primeras 25)</Text>
              {lastImportResponse.results!.slice(0, 25).map((result) => (
                <View key={`${result.rowNumber}-${result.status}-${result.id || ''}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
                  <Text style={{ fontSize: 12, color: colors.gray500, width: 50 }}>Fila {result.rowNumber}</Text>
                  <Text style={{ fontSize: 14 }}>{result.status === 'created' ? ICONS.check : result.status === 'updated' ? ICONS.info : ICONS.warning}</Text>
                  <View style={{ minWidth: 70 }}>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: result.status === 'error' ? colors.error : result.status === 'created' ? '#166534' : colors.primary, textTransform: 'uppercase' }}>{result.status}</Text>
                  </View>
                  <Text style={{ fontSize: 12, color: colors.gray600, flex: 1 }} numberOfLines={2}>{result.message || result.id || '-'}</Text>
                </View>
              ))}
            </View>
          )}

          <View style={{ marginTop: 12 }}>
            <ActionBtn label="Descargar reporte" onPress={() => void handleDownloadReport()} icon={ICONS.export} variant="secondary" />
          </View>
        </Card>
      )}
    </View>
  );
}
