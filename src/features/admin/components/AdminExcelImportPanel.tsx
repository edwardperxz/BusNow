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
        if (!routeCode || !routeCodesSet.has(routeCode)) {
          errors.push({ rowNumber, message: `routeCode no existe: ${routeCode || '(vacio)'}` });
        }
      }

      if (section === 'buses') {
        const routeCode = String(row.routeCode ?? '').trim().toUpperCase();
        const cityId = String(row.cityId ?? '').trim();

        if (!routeCode || !routeCodesSet.has(routeCode)) {
          errors.push({ rowNumber, message: `routeCode no existe: ${routeCode || '(vacio)'}` });
        }
        if (!cityId || !cityIdsSet.has(cityId)) {
          errors.push({ rowNumber, message: `cityId no existe: ${cityId || '(vacio)'}` });
        }
      }

      if (section === 'users') {
        const cityId = String(row.cityId ?? '').trim();
        if (!cityId || !cityIdsSet.has(cityId)) {
          errors.push({ rowNumber, message: `cityId no existe: ${cityId || '(vacio)'}` });
        }
      }
    });

    return errors;
  };

  const handleDownloadTemplate = async () => {
    try {
      await downloadAdminTemplate(section);
    } catch (error) {
      Alert.alert('Error', `No se pudo descargar la plantilla para ${sectionLabel}.`);
    }
  };

  const handleSelectExcel = async () => {
    if (disabled) {
      if (disabledReason) {
        Alert.alert('Accion no disponible', disabledReason);
      }
      return;
    }

    setIsSelecting(true);
    try {
      const parsed = await pickAndParseAdminExcel(section);
      if (!parsed) {
        return;
      }
      setParsedExcel(parsed);
    } catch (error) {
      Alert.alert('Error', 'No se pudo leer el archivo Excel seleccionado.');
    } finally {
      setIsSelecting(false);
    }
  };

  const handleValidateAndImport = async () => {
    if (disabled) {
      if (disabledReason) {
        Alert.alert('Accion no disponible', disabledReason);
      }
      return;
    }

    if (!parsedExcel) {
      Alert.alert('Archivo requerido', 'Selecciona un archivo Excel antes de validar y cargar.');
      return;
    }

    if (parsedExcel.missingColumns.length > 0) {
      Alert.alert('Columnas faltantes', `Faltan columnas requeridas: ${parsedExcel.missingColumns.join(', ')}`);
      return;
    }

    if (parsedExcel.errors.length > 0) {
      const firstErrors = parsedExcel.errors.slice(0, 5).map((error) => `Fila ${error.rowNumber}: ${error.message}`).join('\n');
      Alert.alert('Validacion fallida', `${firstErrors}${parsedExcel.errors.length > 5 ? '\n...' : ''}`);
      return;
    }

    const crossErrors = buildCrossValidationErrors(parsedExcel.rows);
    if (crossErrors.length > 0) {
      const firstCrossErrors = crossErrors.slice(0, 5).map((error) => `Fila ${error.rowNumber}: ${error.message}`).join('\n');
      Alert.alert('Validacion cruzada fallida', `${firstCrossErrors}${crossErrors.length > 5 ? '\n...' : ''}`);
      return;
    }

    setIsImporting(true);
    try {
      const response = await onImportRows(section, parsedExcel.rows);
      setLastImportResponse(response);
      setParsedExcel(null);
    } catch (error) {
      Alert.alert('Error', 'No se pudo completar la carga masiva.');
    } finally {
      setIsImporting(false);
    }
  };

  const handleDownloadReport = async () => {
    if (!lastImportResponse?.results?.length) {
      Alert.alert('Sin datos', 'No hay resultados de importacion para exportar.');
      return;
    }

    try {
      await downloadImportReport(section, lastImportResponse.results);
    } catch (error) {
      Alert.alert('Error', 'No se pudo descargar el reporte de importacion.');
    }
  };

  return (
    <View style={{ ...CommonStyles.card(colors), gap: 12 }}>
      <Text style={{ ...CommonStyles.typography.h3, color: colors.gray800 }}>Carga masiva de {sectionLabel.toLowerCase()}</Text>

      <View
        style={{
          borderWidth: 1,
          borderColor: '#9CC8F1',
          backgroundColor: '#D9ECFF',
          borderRadius: 12,
          padding: 12,
          gap: 4,
        }}
      >
        <Text style={{ color: '#0E3C66', fontWeight: '700' }}>Use la plantilla demo para mantener el formato correcto.</Text>
        <Text style={{ color: '#234B6B' }}>
          La carga valida columnas, formatos y resume el resultado por fila.
        </Text>
      </View>

      <View style={{ borderRadius: 12, borderWidth: 1, borderColor: colors.gray200, padding: 12, gap: 8 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {schema.map((column) => (
            <View key={column.key} style={{ width: '48%', marginBottom: 2 }}>
              <Text style={{ color: colors.gray800, fontWeight: '700' }}>
                {column.label} {column.required ? '*' : ''}
              </Text>
              <Text style={{ color: colors.gray600, fontSize: 12 }}>Columna: {column.key}</Text>
              <Text style={{ color: colors.gray500, fontSize: 12 }}>Ejemplo: {column.example}</Text>
            </View>
          ))}
        </View>
      </View>

      {parsedExcel ? (
        <View style={{ borderRadius: 10, borderWidth: 1, borderColor: colors.gray200, padding: 10, gap: 6 }}>
          <Text style={{ color: colors.gray800, fontWeight: '700' }}>Archivo: {parsedExcel.fileName}</Text>
          <Text style={{ color: colors.gray600 }}>Filas detectadas: {parsedExcel.rows.length}</Text>
          <Text style={{ color: parsedExcel.errors.length ? colors.error : '#0E7A2F', fontWeight: '700' }}>
            Errores de validacion: {parsedExcel.errors.length}
          </Text>
          {parsedExcel.missingColumns.length > 0 ? (
            <Text style={{ color: colors.error }}>Columnas faltantes: {parsedExcel.missingColumns.join(', ')}</Text>
          ) : null}
        </View>
      ) : null}

      <ScrollView horizontal contentContainerStyle={{ gap: 10 }} showsHorizontalScrollIndicator={false}>
        <TouchableOpacity onPress={() => void handleDownloadTemplate()} style={CommonStyles.secondaryButton(colors)}>
          <Text style={CommonStyles.secondaryButtonText(colors)}>Descargar plantilla</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => void handleSelectExcel()}
          style={CommonStyles.secondaryButton(colors)}
          disabled={isSelecting || isImporting}
        >
          {isSelecting ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Text style={CommonStyles.secondaryButtonText(colors)}>Seleccionar Excel</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => void handleValidateAndImport()}
          style={[CommonStyles.primaryButton(colors), (isImporting || disabled) && { opacity: 0.7 }]}
          disabled={isImporting || disabled}
        >
          {isImporting ? (
            <ActivityIndicator size="small" color={colors.white} />
          ) : (
            <Text style={CommonStyles.primaryButtonText}>Validar y cargar</Text>
          )}
        </TouchableOpacity>

        {lastImportResponse?.results?.length ? (
          <TouchableOpacity onPress={() => void handleDownloadReport()} style={CommonStyles.secondaryButton(colors)}>
            <Text style={CommonStyles.secondaryButtonText(colors)}>Descargar reporte</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>

      {disabled && disabledReason ? <Text style={{ color: colors.error }}>{disabledReason}</Text> : null}

      {lastImportResponse?.summary ? (
        <View style={{ borderRadius: 12, borderWidth: 1, borderColor: colors.gray200, padding: 10, gap: 8 }}>
          <Text style={{ color: colors.gray800, fontWeight: '700' }}>Resumen de importacion</Text>
          {lastImportResponse.importSessionId ? (
            <Text style={{ color: colors.gray500, fontSize: 12 }}>Sesion: {lastImportResponse.importSessionId}</Text>
          ) : null}
          <Text style={{ color: colors.gray700 }}>
            Total: {lastImportResponse.summary.totalRows} | Exitos: {lastImportResponse.summary.successCount} | Errores: {lastImportResponse.summary.errorCount}
          </Text>
          <Text style={{ color: colors.gray700 }}>
            Creados: {lastImportResponse.summary.createdCount} | Actualizados: {lastImportResponse.summary.updatedCount}
          </Text>

          {lastImportResponse.results?.length ? (
            <View style={{ borderTopWidth: 1, borderTopColor: colors.gray200, paddingTop: 8, gap: 6 }}>
              <Text style={{ color: colors.gray800, fontWeight: '700' }}>Detalle por fila (primeras 25)</Text>
              {lastImportResponse.results.slice(0, 25).map((result) => (
                <View key={`${result.rowNumber}-${result.status}-${result.id || ''}`} style={{ flexDirection: 'row', gap: 8 }}>
                  <Text style={{ width: 62, color: colors.gray600 }}>Fila {result.rowNumber}</Text>
                  <Text
                    style={{
                      minWidth: 90,
                      color:
                        result.status === 'error'
                          ? colors.error
                          : result.status === 'created'
                            ? '#0E7A2F'
                            : colors.primary,
                      fontWeight: '700',
                    }}
                  >
                    {result.status.toUpperCase()}
                  </Text>
                  <Text style={{ flex: 1, color: colors.gray700 }} numberOfLines={2}>
                    {result.message || result.id || '-'}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
