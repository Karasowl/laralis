/**
 * Clinic Snapshot System - Type Definitions
 *
 * Respaldos por clínica. La lista de tablas sale de lib/snapshots/clinic-rows.ts.
 */

// ============================================================================
// Core Types
// ============================================================================

export interface ClinicSnapshot {
  metadata: SnapshotMetadata
  manifest: SnapshotManifest
  data: ClinicData
  /** Ajustes de la propia clínica, sin credenciales. No existe en el formato 1 */
  clinic?: Record<string, unknown>
}

export interface SnapshotMetadata {
  /** UUID del snapshot */
  id: string
  /** Formato del archivo. Los respaldos sin este número son del formato 1 */
  format?: number
  /** ID de la clínica */
  clinicId: string
  /** Nombre de la clínica para referencia */
  clinicName: string
  /** ID del workspace */
  workspaceId: string
  /** Timestamp ISO de creación */
  createdAt: string
  /** Usuario que creó el snapshot */
  createdBy: {
    userId: string
    email: string
  }
  /** Tipo de snapshot */
  type: SnapshotType
  /** Versión del schema de la base de datos */
  schemaVersion: number
  /** Versión de la aplicación */
  appVersion: string
  /** Checksums para verificación de integridad */
  checksums: SnapshotChecksums
  /** Estadísticas del snapshot */
  stats: SnapshotStats
}

export type SnapshotType = 'manual' | 'scheduled' | 'pre-restore'

export interface SnapshotChecksums {
  /** SHA-256 del snapshot completo */
  bundle: string
  /** SHA-256 por tabla */
  perTable: Record<string, string>
}

export interface SnapshotStats {
  /** Total de registros en el snapshot */
  totalRecords: number
  /** Registros por tabla */
  recordsByTable: Record<string, number>
  /** Tamaño comprimido en bytes */
  compressedSizeBytes: number
  /** Tamaño sin comprimir en bytes */
  uncompressedSizeBytes: number
  /** Duración de la exportación en ms */
  exportDurationMs: number
}

// ============================================================================
// Manifest Types
// ============================================================================

export interface SnapshotManifest {
  /** Lista de tablas incluidas */
  tables: TableManifestEntry[]
  /** Orden correcto de inserción (respeta FKs) */
  foreignKeyOrder: string[]
  /** Timestamp de cuando se descubrieron las tablas */
  discoveredAt: string
  /** Método de descubrimiento (siempre 'dynamic') */
  discoveryMethod: 'dynamic'
}

export interface TableManifestEntry {
  /** Nombre de la tabla */
  name: string
  /** Categoría de la tabla */
  category: TableCategory
  /** Tabla padre (para tablas indirectas) */
  parentTable?: string
  /** Columna FK hacia la tabla padre */
  parentColumn?: string
  /** Número de registros */
  recordCount: number
  /** Checksum SHA-256 de los datos */
  checksum: string
  /** Columnas incluidas */
  columns: string[]
}

export type TableCategory = 'direct' | 'indirect' | 'hybrid'

// ============================================================================
// Data Types
// ============================================================================

/** Datos de la clínica indexados por nombre de tabla */
export type ClinicData = Record<string, unknown[]>

// ============================================================================
// Export Options
// ============================================================================

export interface ExportOptions {
  /** Tipo de snapshot */
  type: SnapshotType
  /** Cifrar el contenido (AES-256) */
  encrypt?: boolean
  /** Comprimir (gzip) - siempre true */
  compress?: boolean
  /** Usuario que realiza la exportación */
  userId: string
  /** Email del usuario */
  userEmail: string
}

export interface ExportResult {
  /** ID del snapshot creado */
  snapshotId: string
  /** Ruta en storage */
  storagePath: string
  /** Estadísticas */
  stats: SnapshotStats
}

// ============================================================================
// Restore Options
// ============================================================================

export interface RestoreOptions {
  /** Modo de restauración */
  mode: RestoreMode
  /** Crear backup antes de restaurar (recomendado) */
  createBackupFirst: boolean
  /** Tablas específicas a restaurar (opcional, default: todas) */
  tables?: string[]
  /** Modo simulación (no hace cambios) */
  dryRun?: boolean
}

export type RestoreMode = 'replace' | 'merge'

export interface RestoreResult {
  /** Si la restauración fue exitosa */
  success: boolean
  /** ID del snapshot pre-restore (si se creó backup) */
  preRestoreSnapshotId?: string
  /** Registros restaurados por tabla */
  restoredRecords: Record<string, number>
  /** Registros de hoy que no estaban en el respaldo y se quitaron, por tabla */
  removedRecords?: Record<string, number>
  /** Registros omitidos por tabla */
  skippedRecords: Record<string, number>
  /** Códigos de lo que la persona debe revisar después de restaurar */
  warnings?: string[]
  /** Errores encontrados */
  errors: RestoreError[]
  /** Duración total en ms */
  durationMs: number
}

export interface RestoreError {
  /** Tabla donde ocurrió el error */
  table: string
  /** ID del registro (si aplica) */
  recordId?: string
  /** Mensaje de error */
  message: string
  /** Si el error es fatal */
  fatal: boolean
}

// ============================================================================
// Storage
// ============================================================================

export const DEFAULT_STORAGE_CONFIG = {
  bucketName: 'clinic-snapshots',
  /** Días de retención. La pantalla de respaldos promete 30 */
  retentionDays: 30,
}

// ============================================================================
// Error Types
// ============================================================================

export class SnapshotError extends Error {
  constructor(
    message: string,
    public code: SnapshotErrorCode,
    public details?: unknown
  ) {
    super(message)
    this.name = 'SnapshotError'
  }
}

export type SnapshotErrorCode =
  | 'DISCOVERY_FAILED'
  | 'EXPORT_FAILED'
  | 'STORAGE_UPLOAD_FAILED'
  | 'STORAGE_DOWNLOAD_FAILED'
  | 'CHECKSUM_MISMATCH'
  | 'RESTORE_FAILED'
  | 'PERMISSION_DENIED'
  | 'SNAPSHOT_NOT_FOUND'
  | 'INVALID_SNAPSHOT'
  | 'QUOTA_EXCEEDED'
