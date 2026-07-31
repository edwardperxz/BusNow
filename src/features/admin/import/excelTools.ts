import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import * as XLSX from 'xlsx';

import {
  ADMIN_IMPORT_SCHEMAS,
  ADMIN_IMPORT_SECTION_LABELS,
  AdminImportSection,
  ParsedExcelPayload,
  ParsedExcelRow,
} from './excelSchemas';

export interface ImportReportRow {
  rowNumber: number;
  status: 'created' | 'updated' | 'error';
  id?: string;
  message?: string;
}

function toRecord(row: unknown): Record<string, unknown> {
  return typeof row === 'object' && row !== null ? (row as Record<string, unknown>) : {};
}

function normalizeCell(value: unknown): string | number | boolean | null {
  if (value === null || value === undefined) {
    return null;
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }

  const asText = String(value).trim();
  if (!asText) {
    return null;
  }

  const lowered = asText.toLowerCase();
  if (lowered === 'true') return true;
  if (lowered === 'false') return false;

  const maybeNumber = Number(asText);
  if (!Number.isNaN(maybeNumber) && /^-?\d+(\.\d+)?$/.test(asText)) {
    return maybeNumber;
  }

  return asText;
}

function isCoordinateInRange(value: unknown, min: number, max: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= min && parsed <= max;
}

function validateRows(section: AdminImportSection, rows: ParsedExcelRow[]) {
  const errors: Array<{ rowNumber: number; message: string }> = [];

  rows.forEach((row, index) => {
    const rowNumber = index + 2;

    if (section === 'routes') {
      const status = String(row.status ?? '').toLowerCase();
      if (!['active', 'limited', 'maintenance'].includes(status)) {
        errors.push({ rowNumber, message: 'status invalido. Usa active, limited o maintenance.' });
      }

      const coordinateFields = ['startLat', 'startLng', 'midLat', 'midLng', 'endLat', 'endLng'] as const;
      coordinateFields.forEach((field) => {
        const isLat = field.toLowerCase().includes('lat');
        if (!isCoordinateInRange(row[field], isLat ? -90 : -180, isLat ? 90 : 180)) {
          errors.push({ rowNumber, message: `${field} invalido.` });
        }
      });
    }

    if (section === 'stops') {
      const time = String(row.time ?? '');
      if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(time)) {
        errors.push({ rowNumber, message: 'time invalido. Usa formato HH:MM.' });
      }
      if (!isCoordinateInRange(row.latitude, -90, 90)) {
        errors.push({ rowNumber, message: 'latitude invalido.' });
      }
      if (!isCoordinateInRange(row.longitude, -180, 180)) {
        errors.push({ rowNumber, message: 'longitude invalido.' });
      }
      if (!Number.isFinite(Number(row.order)) || Number(row.order) <= 0) {
        errors.push({ rowNumber, message: 'order invalido. Debe ser mayor a 0.' });
      }
    }

    if (section === 'users') {
      const email = String(row.email ?? '').trim();
      if (!/^\S+@\S+\.\S+$/.test(email)) {
        errors.push({ rowNumber, message: 'email invalido.' });
      }
      const role = String(row.role ?? '').toLowerCase();
      if (!['passenger', 'driver', 'admin'].includes(role)) {
        errors.push({ rowNumber, message: 'role invalido. Usa passenger, driver o admin.' });
      }
    }

    if (section === 'buses') {
      const status = String(row.status ?? '').toLowerCase();
      if (!['active', 'inactive', 'paused'].includes(status)) {
        errors.push({ rowNumber, message: 'status invalido. Usa active, inactive o paused.' });
      }
      if (!isCoordinateInRange(row.latitude, -90, 90)) {
        errors.push({ rowNumber, message: 'latitude invalido.' });
      }
      if (!isCoordinateInRange(row.longitude, -180, 180)) {
        errors.push({ rowNumber, message: 'longitude invalido.' });
      }
    }

    if (section === 'cities') {
      if (!isCoordinateInRange(row.centerLat, -90, 90)) {
        errors.push({ rowNumber, message: 'centerLat invalido.' });
      }
      if (!isCoordinateInRange(row.centerLng, -180, 180)) {
        errors.push({ rowNumber, message: 'centerLng invalido.' });
      }
    }
  });

  return errors;
}

export async function pickAndParseAdminExcel(section: AdminImportSection): Promise<ParsedExcelPayload | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets.length) {
    return null;
  }

  const file = result.assets[0];
  const base64 = await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.Base64 });
  const workbook = XLSX.read(base64, { type: 'base64' });
  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: '' });

  const schema = ADMIN_IMPORT_SCHEMAS[section];
  const missingColumns = schema
    .filter((column) => column.required)
    .map((column) => column.key)
    .filter((key) => !rawRows.every((row) => Object.prototype.hasOwnProperty.call(row, key)));

  const rows = rawRows.map((rawRow) => {
    const safeRow = toRecord(rawRow);
    const nextRow: ParsedExcelRow = {};

    schema.forEach((column) => {
      nextRow[column.key] = normalizeCell(safeRow[column.key]);
    });

    return nextRow;
  });

  const requiredFieldErrors: Array<{ rowNumber: number; message: string }> = [];
  rows.forEach((row, index) => {
    const rowNumber = index + 2;
    schema.forEach((column) => {
      if (!column.required) return;
      const value = row[column.key];
      const empty = value === null || String(value).trim() === '';
      if (empty) {
        requiredFieldErrors.push({ rowNumber, message: `${column.key} es requerido.` });
      }
    });
  });

  const semanticErrors = validateRows(section, rows);

  return {
    fileName: file.name,
    rows,
    errors: [...requiredFieldErrors, ...semanticErrors],
    missingColumns,
  };
}

export async function downloadAdminTemplate(section: AdminImportSection): Promise<void> {
  const schema = ADMIN_IMPORT_SCHEMAS[section];
  const headers = schema.map((column) => column.key);
  const sample = schema.map((column) => column.example);
  const notesHeader = schema.map((column) => `${column.label}${column.required ? ' *' : ''}`);

  const sheet = XLSX.utils.aoa_to_sheet([headers, sample, notesHeader]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'plantilla');

  const fileName = `plantilla_${section}.xlsx`;

  if (Platform.OS === 'web') {
    const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return;
  }

  const base64 = XLSX.write(workbook, { bookType: 'xlsx', type: 'base64' });
  const fileUri = `${FileSystem.cacheDirectory}${fileName}`;
  await FileSystem.writeAsStringAsync(fileUri, base64, { encoding: FileSystem.EncodingType.Base64 });

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(fileUri, {
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      dialogTitle: `Plantilla ${ADMIN_IMPORT_SECTION_LABELS[section]}`,
    });
  }
}

export async function downloadImportReport(section: AdminImportSection, rows: ImportReportRow[]): Promise<void> {
  if (!rows.length) {
    return;
  }

  const tableRows = rows.map((row) => ({
    rowNumber: row.rowNumber,
    status: row.status,
    id: row.id || '',
    message: row.message || '',
  }));

  const worksheet = XLSX.utils.json_to_sheet(tableRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'reporte');

  const fileName = `reporte_importacion_${section}_${Date.now()}.xlsx`;

  if (Platform.OS === 'web') {
    const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return;
  }

  const base64 = XLSX.write(workbook, { bookType: 'xlsx', type: 'base64' });
  const fileUri = `${FileSystem.cacheDirectory}${fileName}`;
  await FileSystem.writeAsStringAsync(fileUri, base64, { encoding: FileSystem.EncodingType.Base64 });

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(fileUri, {
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      dialogTitle: `Reporte ${ADMIN_IMPORT_SECTION_LABELS[section]}`,
    });
  }
}
