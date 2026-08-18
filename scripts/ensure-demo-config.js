#!/usr/bin/env node
/**
 * `src/demo/demoConfig.ts` no se versiona (contiene el dataset real de la ruta de demo),
 * pero cuatro módulos lo importan. Sin él, un clon limpio no compila.
 *
 * Este script, enganchado a `postinstall`, crea el archivo a partir de la plantilla
 * versionada `demoConfig.example.ts` solo si todavía no existe. Nunca sobrescribe
 * un `demoConfig.ts` local.
 */
const fs = require('fs');
const path = require('path');

const demoDir = path.join(__dirname, '..', 'src', 'demo');
const target = path.join(demoDir, 'demoConfig.ts');
const template = path.join(demoDir, 'demoConfig.example.ts');

if (fs.existsSync(target)) {
  process.exit(0);
}

if (!fs.existsSync(template)) {
  console.warn('[demo] No se encontró demoConfig.example.ts; se omite la generación.');
  process.exit(0);
}

fs.copyFileSync(template, target);
console.log('[demo] Generado src/demo/demoConfig.ts desde la plantilla (modo demo desactivado).');
