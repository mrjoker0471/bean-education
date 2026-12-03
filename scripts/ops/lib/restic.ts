// ─── OPS-2B: Restic repository-engine adapter (thin, honest, fail-closed) ────
//
// The backup/restore toolkit shells out to the OFFICIAL Restic CLI as an
// external host dependency. This module is the ONLY place that knows about
// the restic process surface.
//
// Safety rules enforced here:
//   • The repository password never travels on a command line. It is handed
//     to restic exclusively through RESTIC_PASSWORD_FILE (securely
//     permissioned, 0600) or RESTIC_PASSWORD_COMMAND. A bare RESTIC_PASSWORD
//     environment variable is refused outright (process listings / shell
//     history leak risk).
//   • The child process receives a MINIMAL environment (PATH/HOME/TMPDIR plus
//     the explicit restic variables) — the parent's secrets never leak into
//     restic.
//   • Every invocation is bounded by a timeout — a hung restic call fails
//     closed instead of hanging the backup forever.
//   • Any error text that could contain a repository URL with embedded
//     credentials is redacted before it is surfaced.
//
// S3-compatible remote locations (OPS-2 amendment):
//   • Locations are parsed strictly: s3:https://<endpoint>/<bucket>/<prefix>.
//     The endpoint and region are operator-supplied — they are NEVER guessed.
//   • Embedded credentials in the location URL are refused outright; AWS
//     credentials come exclusively from an explicit, securely permissioned
//     (0600) credentials file (--credentials-file /
//     BEAN_BACKUP_AWS_CREDENTIALS_FILE). Only AWS_ACCESS_KEY_ID,
//     AWS_SECRET_ACCESS_KEY and optional AWS_DEFAULT_REGION are accepted and
//     forwarded; the file may carry nothing else.
//   • AWS credentials are never inherited from the parent environment — if any
//     credential-bearing AWS variable is present there, the toolkit refuses to
//     run (fail closed) rather than silently guessing which credential applies.
//   • An S3 location WITHOUT an explicit credentials file is refused; a
//     credentials file with a non-S3 location is refused too.
//   • Secret values never appear in errors, logs or test output.
//
// Tested with restic 0.18.0 (official release, SHA256-verified against the
// published SHA256SUMS). Minimum supported floor: 0.17.0 (documented in
// docs/OPS-2-BACKUP-RESTORE.md). The exact version is recorded in every
// backup manifest so a restore always knows what created it.

import { execFile } from 'node:child_process'
import { readFile, stat } from 'node:fs/promises'

/** Minimum restic version the toolkit is documented to support. */
export const RESTIC_MIN_VERSION = '0.17.0'
/** The version this milestone was actually tested against. */
export const RESTIC_TESTED_VERSION = '0.18.0'

const RESTIC_TIMEOUT_MS = 10 * 60_000

/** Compare dotted version strings numerically (a >= b). */
export function versionAtLeast(actual: string, minimum: string): boolean {
  const a = actual.split('.').map((n) => Number.parseInt(n, 10))
  const b = minimum.split('.').map((n) => Number.parseInt(n, 10))
  if (a.some((n) => Number.isNaN(n)) || b.some((n) => Number.isNaN(n))) return false
  for (let i = 0; i < 3; i++) {
    const av = a[i] ?? 0
    const bv = b[i] ?? 0
    if (av !== bv) return av > bv
  }
  return true
}

/** Parse "restic 0.18.0 compiled with go1.24.1 ..." → "0.18.0" (or null). */
export function parseResticVersion(versionOutput: string): string | null {
  const m = /^restic\s+(\d+\.\d+\.\d+)\b/.exec(versionOutput.trim())
  return m ? m[1] : null
}

/** Redact credentials embedded in repository URLs before any text is printed. */
export function redactRepositoryUrl(text: string): string {
  return text
    .replace(/(rest?:\/\/)[^/\s@]+:[^/\s@]+@/g, '$1***:***@')
    .replace(/(https?:\/\/)[^\s@/]+:[^\s@/]+@/g, '$1***:***@')
}

export interface ResticConnectionSpec {
  /** Restic location spec: a local directory path, rest:/s3:/rclone:… backend. */
  repository: string
  /** Absolute path to a securely permissioned password file (0600). */
  passwordFile?: string
  /** Password command whose stdout is the password (restic-native contract). */
  passwordCommand?: string
  /**
   * Path to a securely permissioned (0600) AWS credentials file. REQUIRED for
   * S3-compatible locations (s3:…), REFUSED for non-S3 locations. Parsed
   * strictly: only AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY and optional
   * AWS_DEFAULT_REGION are accepted; approved variables are forwarded to the
   * restic child process and nothing else.
   */
  credentialsFile?: string
}

// ─── S3-compatible location parsing (restic 0.18 native backend) ─────────────

export interface S3LocationParts {
  /** Endpoint host[:port] as written by the operator (scheme stripped). */
  endpoint: string
  /** First path segment — the bucket name. */
  bucket: string
  /** Remaining path segments joined by "/" ("" when absent). */
  prefix: string
}

export type S3LocationResolution =
  | { ok: true; parts: S3LocationParts }
  | { ok: false; error: string }

/**
 * Parse an S3-compatible restic location: s3:https://<endpoint>/<bucket>/<prefix>.
 * Fail-closed rules:
 *   • the endpoint URL scheme must be stated explicitly (https:// or http://);
 *   • embedded credentials (user:pass@) are REFUSED — AWS credentials come
 *     exclusively from the explicit credentials file;
 *   • query strings and fragments are refused;
 *   • "."/".." path segments, whitespace and "@"/":" characters in
 *     bucket/prefix are refused (dot-segments are checked on the RAW string
 *     before URL parsing, because the URL constructor silently normalizes
 *     "/a/../b" into "/b");
 *   • URL semantics normalize default ports away (https ":443" → dropped) —
 *     the endpoint is exactly what the URL parser preserves.
 * Provider-specific bucket-name rules are NOT enforced here — the operator
 * owns provider compliance. The endpoint and region are never guessed.
 */
export function parseS3Location(repository: string): S3LocationResolution {
  const m = /^s3:(https?:\/\/.+)$/i.exec(repository.trim())
  if (!m) {
    if (/^s3:/i.test(repository.trim())) {
      return {
        ok: false,
        error:
          'invalid S3-compatible location — restic requires the form ' +
          's3:https://<endpoint>/<bucket>/<prefix>; the endpoint URL scheme must be ' +
          'stated explicitly (the endpoint itself is operator-supplied and never guessed)',
      }
    }
    return { ok: false, error: 'not an S3-compatible location (s3:…)' }
  }
  // Refuse dot-segments in the RAW location BEFORE URL parsing: the URL
  // constructor silently normalizes "/bucket/../escape" into "/escape", which
  // would let traversal slip through validation unnoticed.
  {
    const raw = m[1]
    const schemeEnd = raw.indexOf('://') + 3
    const firstSlash = raw.indexOf('/', schemeEnd)
    const rawPath = firstSlash === -1 ? '' : raw.slice(firstSlash).split(/[?#]/)[0]
    const rawSegments = rawPath.split('/').filter((s) => s.length > 0)
    if (rawSegments.some((s) => s === '.' || s === '..')) {
      return { ok: false, error: 'invalid S3-compatible location — "." or ".." path segments are refused' }
    }
  }
  let url: URL
  try {
    url = new URL(m[1])
  } catch {
    return { ok: false, error: 'invalid S3-compatible location — the endpoint URL does not parse' }
  }
  if (url.username !== '' || url.password !== '') {
    return {
      ok: false,
      error:
        'invalid S3-compatible location — embedded credentials in the endpoint URL are ' +
        'refused; AWS credentials come exclusively from the explicit credentials file',
    }
  }
  if (url.search !== '' || url.hash !== '') {
    return {
      ok: false,
      error: 'invalid S3-compatible location — query strings and fragments are not part of the location format',
    }
  }
  const endpoint = url.host
  if (!endpoint) return { ok: false, error: 'invalid S3-compatible location — the endpoint is missing' }
  let rawPath: string
  try {
    rawPath = decodeURIComponent(url.pathname)
  } catch {
    return { ok: false, error: 'invalid S3-compatible location — the bucket/prefix path contains malformed escapes' }
  }
  const segments = rawPath.split('/').filter((s) => s.length > 0)
  if (segments.length === 0) {
    return { ok: false, error: 'invalid S3-compatible location — the bucket path segment is missing' }
  }
  const bucket = segments[0]
  const prefixSegments = segments.slice(1)
  if (bucket === '.' || bucket === '..' || prefixSegments.some((s) => s === '.' || s === '..')) {
    return { ok: false, error: 'invalid S3-compatible location — "." or ".." path segments are refused' }
  }
  if (/[\s@:]/.test(bucket) || /[\s@:]/.test(prefixSegments.join('/'))) {
    return {
      ok: false,
      error: 'invalid S3-compatible location — whitespace and "@" or ":" characters are refused in bucket/prefix',
    }
  }
  return { ok: true, parts: { endpoint, bucket, prefix: prefixSegments.join('/') } }
}

// ─── AWS credentials-file contract (S3-compatible repositories) ──────────────

export interface AwsCredentials {
  accessKeyId: string
  secretAccessKey: string
  region?: string
}

export type AwsCredentialsResolution =
  | { ok: true; credentials: AwsCredentials }
  | { ok: false; error: string }

/**
 * The exact variables that may appear in the credentials file AND be forwarded
 * to the restic child process. Nothing else is accepted; nothing else travels.
 */
export const AWS_CREDENTIALS_ALLOWED_KEYS = [
  'AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY',
  'AWS_DEFAULT_REGION',
] as const

/**
 * Credential-bearing AWS variables that must NOT be present in the parent
 * environment when an S3 repository is used. The toolkit refuses to run
 * (fail closed) instead of silently guessing which credential applies —
 * AWS credentials are never inherited.
 */
export const AWS_INHERIT_FORBIDDEN_VARS = [
  'AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY',
  'AWS_SESSION_TOKEN',
  'AWS_SECURITY_TOKEN',
  'AWS_PROFILE',
  'AWS_SHARED_CREDENTIALS_FILE',
  'AWS_DEFAULT_REGION',
] as const

/** First credential-bearing AWS variable present in the parent env (name only). */
export function firstInheritedAwsVariable(env: Record<string, string | undefined> = process.env): string | null {
  for (const name of AWS_INHERIT_FORBIDDEN_VARS) {
    if (env[name] !== undefined) return name
  }
  return null
}

/**
 * Strict parser for the AWS credentials file. Format: KEY=VALUE lines, one per
 * line; blank lines and # comments ignored. Refusals (all fail-closed):
 * unknown keys, duplicate keys, empty values, values containing whitespace or
 * control characters, missing required keys, malformed lines.
 * Error messages mention key NAMES and line numbers only — never values.
 */
export function parseAwsCredentialsText(text: string): AwsCredentialsResolution {
  const seen = new Map<string, string>()
  const lines = text.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    if (line.length === 0 || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) {
      return { ok: false, error: `credentials file line ${i + 1}: expected KEY=VALUE` }
    }
    const key = line.slice(0, eq).trim()
    const value = line.slice(eq + 1).trim()
    if (!(AWS_CREDENTIALS_ALLOWED_KEYS as readonly string[]).includes(key)) {
      return {
        ok: false,
        error:
          `credentials file line ${i + 1}: unknown key "${key}" — allowed keys are ` +
          'AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY and optional AWS_DEFAULT_REGION',
      }
    }
    if (seen.has(key)) {
      return { ok: false, error: `credentials file line ${i + 1}: duplicate key "${key}"` }
    }
    if (value.length === 0) {
      return { ok: false, error: `credentials file line ${i + 1}: key "${key}" has an empty value` }
    }
    if (/[\s\u0000-\u001f]/.test(value)) {
      return {
        ok: false,
        error: `credentials file line ${i + 1}: key "${key}" contains whitespace or control characters — refusing`,
      }
    }
    seen.set(key, value)
  }
  const accessKeyId = seen.get('AWS_ACCESS_KEY_ID')
  const secretAccessKey = seen.get('AWS_SECRET_ACCESS_KEY')
  if (!accessKeyId) {
    return { ok: false, error: 'credentials file is missing the required key AWS_ACCESS_KEY_ID' }
  }
  if (!secretAccessKey) {
    return { ok: false, error: 'credentials file is missing the required key AWS_SECRET_ACCESS_KEY' }
  }
  const region = seen.get('AWS_DEFAULT_REGION')
  return {
    ok: true,
    credentials: region ? { accessKeyId, secretAccessKey, region } : { accessKeyId, secretAccessKey },
  }
}

/**
 * Load and validate the AWS credentials file from disk: it must exist, be a
 * regular non-empty file with 0600 permissions (no group/other bits), and
 * pass the strict text parser. Secret values never appear in errors.
 */
export async function resolveAwsCredentialsFile(filePath: string): Promise<AwsCredentialsResolution> {
  let st
  try {
    st = await stat(filePath)
  } catch {
    return { ok: false, error: `AWS credentials file does not exist: ${filePath}` }
  }
  if (!st.isFile()) return { ok: false, error: 'AWS credentials file must be a regular file' }
  if (st.size === 0) return { ok: false, error: 'AWS credentials file is empty' }
  if ((st.mode & 0o077) !== 0) {
    return {
      ok: false,
      error:
        'AWS credentials file is too permissive — it must not be readable by group or ' +
        `others. Fix with: chmod 600 ${filePath}`,
    }
  }
  let text: string
  try {
    text = await readFile(filePath, 'utf8')
  } catch {
    return { ok: false, error: 'AWS credentials file could not be read' }
  }
  return parseAwsCredentialsText(text)
}

export type ResticEnvResolution =
  | { ok: true; env: Record<string, string> }
  | { ok: false; error: string }

/**
 * Build the minimal child environment for restic and enforce the password
 * policy. Never includes RESTIC_PASSWORD; never echoes secret material.
 */
export async function resolveResticEnv(spec: ResticConnectionSpec): Promise<ResticEnvResolution> {
  if (process.env.RESTIC_PASSWORD !== undefined) {
    return {
      ok: false,
      error:
        'RESTIC_PASSWORD is set in the environment. The toolkit refuses bare password ' +
        'environment variables (leak risk via process listings and shell history). ' +
        'Unset RESTIC_PASSWORD and provide RESTIC_PASSWORD_FILE (0600) or ' +
        'RESTIC_PASSWORD_COMMAND instead.',
    }
  }
  if (!spec.repository) return { ok: false, error: 'repository location is required' }

  const s3 = parseS3Location(spec.repository)
  if (s3.ok && !spec.credentialsFile) {
    return {
      ok: false,
      error:
        'S3-compatible repository locations require an explicit AWS credentials file ' +
        '(--credentials-file / BEAN_BACKUP_AWS_CREDENTIALS_FILE, chmod 600). AWS ' +
        'credentials are never inherited from the parent environment and never ' +
        'embedded in the repository URL.',
    }
  }
  if (!s3.ok && spec.credentialsFile) {
    return {
      ok: false,
      error:
        'an AWS credentials file was supplied but the repository location is not an ' +
        'S3-compatible restic location (s3:https://<endpoint>/<bucket>/<prefix>) — ' +
        'the credentials file only applies to S3-compatible repositories',
    }
  }

  if (!spec.passwordFile && !spec.passwordCommand) {
    return {
      ok: false,
      error:
        'no repository password source configured — provide RESTIC_PASSWORD_FILE ' +
        '(securely permissioned 0600 file, stored OUTSIDE the backup source tree) or ' +
        'RESTIC_PASSWORD_COMMAND',
    }
  }
  if (spec.passwordFile && spec.passwordCommand) {
    return { ok: false, error: 'provide exactly one password source (file or command), not both' }
  }

  const env: Record<string, string> = {
    PATH: process.env.PATH ?? '/usr/bin:/bin',
    HOME: process.env.HOME ?? '/tmp',
    TMPDIR: process.env.TMPDIR ?? '/tmp',
    RESTIC_REPOSITORY: spec.repository,
  }

  if (s3.ok && spec.credentialsFile) {
    const inherited = firstInheritedAwsVariable()
    if (inherited) {
      return {
        ok: false,
        error:
          `refusing to run: ${inherited} is set in the parent environment — AWS variables ` +
          'are never inherited from the parent. Unset it and provide the explicit ' +
          'credentials file instead (--credentials-file, chmod 600).',
      }
    }
    const creds = await resolveAwsCredentialsFile(spec.credentialsFile)
    if (!creds.ok) return creds
    env.AWS_ACCESS_KEY_ID = creds.credentials.accessKeyId
    env.AWS_SECRET_ACCESS_KEY = creds.credentials.secretAccessKey
    if (creds.credentials.region) env.AWS_DEFAULT_REGION = creds.credentials.region
  }
  if (spec.passwordFile) {
    let st
    try {
      st = await stat(spec.passwordFile)
    } catch {
      return { ok: false, error: `RESTIC_PASSWORD_FILE does not exist: ${spec.passwordFile}` }
    }
    if (!st.isFile()) return { ok: false, error: 'RESTIC_PASSWORD_FILE must be a regular file' }
    if (st.size === 0) return { ok: false, error: 'RESTIC_PASSWORD_FILE is empty' }
    if ((st.mode & 0o077) !== 0) {
      return {
        ok: false,
        error:
          'RESTIC_PASSWORD_FILE is too permissive — it must not be readable by group or ' +
          `others. Fix with: chmod 600 ${spec.passwordFile}`,
      }
    }
    env.RESTIC_PASSWORD_FILE = spec.passwordFile
  }
  if (spec.passwordCommand) env.RESTIC_PASSWORD_COMMAND = spec.passwordCommand
  return { ok: true, env }
}

export interface ResticBinary {
  bin: string
  version: string
}

/** Locate the restic binary (explicit override → RESTIC_BIN → PATH) and verify its version. */
export async function resolveResticBinary(opts: { resticBin?: string } = {}): Promise<ResticBinary> {
  const bin = opts.resticBin ?? process.env.RESTIC_BIN ?? 'restic'
  let stdout: string
  try {
    stdout = await runProcess(bin, ['version'], { env: minimalProcessEnv() })
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err)
    throw new Error(
      `restic binary not usable at "${bin}" (${detail}). Restic is a host dependency — ` +
        `install the official release (tested: ${RESTIC_TESTED_VERSION}) and point ` +
        'RESTIC_BIN at it if it is not on PATH.',
    )
  }
  const version = parseResticVersion(stdout)
  if (!version) {
    throw new Error(`could not parse a restic version from "${bin}" output: ${stdout.slice(0, 120)}`)
  }
  if (!versionAtLeast(version, RESTIC_MIN_VERSION)) {
    throw new Error(
      `restic ${version} is below the documented minimum ${RESTIC_MIN_VERSION} ` +
        `(tested version: ${RESTIC_TESTED_VERSION}) — refusing to proceed`,
    )
  }
  return { bin, version }
}

function minimalProcessEnv(): Record<string, string> {
  return {
    PATH: process.env.PATH ?? '/usr/bin:/bin',
    HOME: process.env.HOME ?? '/tmp',
    TMPDIR: process.env.TMPDIR ?? '/tmp',
  }
}

interface RunOpts {
  env: Record<string, string>
  timeoutMs?: number
}

function runProcess(bin: string, args: string[], opts: RunOpts): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      bin,
      args,
      {
        env: opts.env,
        timeout: opts.timeoutMs ?? RESTIC_TIMEOUT_MS,
        maxBuffer: 64 * 1024 * 1024,
        windowsHide: true,
      },
      (err, stdout, stderr) => {
        if (err) {
          const e = new Error(redactRepositoryUrl(`${stderr || stdout || err.message}`).trim())
          e.name = 'ResticCommandError'
          const code = (err as NodeJS.ErrnoException).code
          if (code !== undefined) (e as Error & { exitCode?: unknown }).exitCode = code
          reject(e)
          return
        }
        resolve(redactRepositoryUrl(stdout))
      },
    )
  })
}

// ─── Restic operations ─────────────────────────────────────────────────────────

export interface ResticSnapshotInfo {
  id: string
  time: string
  tags: string[]
}

/**
 * The seam between the backup toolkit and the repository engine. The operator
 * CLIs construct the real CLI adapter (createResticAdapter); unit tests inject
 * a deterministic fake with the same interface.
 */
export interface ResticAdapter {
  readonly version: string
  /** Local filesystem path of the repository, when it is a local directory (informational). */
  readonly repositoryDir?: string
  /** True when the repository is already initialized (has a config). */
  repoInitialized(): Promise<boolean>
  /** Explicit repository initialization — refuses when already initialized. */
  initRepository(): Promise<void>
  /** Snapshot one staged directory. Returns the new snapshot id. */
  backupDirectory(stageDir: string, tags: string[]): Promise<{ snapshotId: string }>
  /** Repository integrity check (optionally reading all data). */
  check(readData: boolean): Promise<void>
  /** Restore a snapshot into a target directory (target handled by caller). */
  restoreSnapshot(snapshotId: string, targetDir: string): Promise<void>
  /** List snapshots (id, time, tags). */
  listSnapshots(): Promise<ResticSnapshotInfo[]>
}

export class ResticRepositoryAlreadyInitialized extends Error {}

/** Local directory of a restic location spec (null for remote backends). */
function localRepoPath(repository: string): string | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(repository)) return null // rest:, s3:, rclone:, b2:, …
  return repository
}

/** Real CLI-backed adapter. Constructed by the operator CLIs; tests inject fakes. */
export function createResticAdapter(spec: ResticConnectionSpec, binary: ResticBinary): ResticAdapter {
  async function run(args: string[], opts?: { timeoutMs?: number }): Promise<string> {
    const env = await resolveResticEnv(spec)
    if (!env.ok) throw new Error(env.error)
    return runProcess(binary.bin, args, { env: env.env, timeoutMs: opts?.timeoutMs })
  }

  async function snapshotsJson(): Promise<ResticSnapshotInfo[]> {
    const out = await run(['snapshots', '--json'])
    try {
      const parsed = JSON.parse(out) as Array<{ id?: string; short_id?: string; time?: string; tags?: string[] }>
      return parsed.map((s) => ({
        id: s.id ?? s.short_id ?? '',
        time: s.time ?? '',
        tags: Array.isArray(s.tags) ? s.tags : [],
      }))
    } catch {
      throw new Error('could not parse `restic snapshots --json` output')
    }
  }

  return {
    version: binary.version,
    repositoryDir: localRepoPath(spec.repository) ?? undefined,

    async repoInitialized(): Promise<boolean> {
      try {
        await snapshotsJson()
        return true
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        if (/unable to open config file|Is there a repository at|config file/i.test(msg)) {
          return false
        }
        // Wrong password etc. must NOT be reported as "not initialized".
        throw err
      }
    },

    async initRepository(): Promise<void> {
      try {
        await run(['init'])
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        if (/already initialized|config file already exists/i.test(msg)) {
          throw new ResticRepositoryAlreadyInitialized(
            'repository is already initialized — refusing to reinitialize (silent ' +
              'reinitialization would orphan every existing snapshot)',
          )
        }
        throw err
      }
    },

    async backupDirectory(stageDir: string, tags: string[]): Promise<{ snapshotId: string }> {
      const args = ['backup', stageDir]
      for (const tag of tags) args.push('--tag', tag)
      const out = await run(args)
      const m = /snapshot\s+([0-9a-f]+)\s+saved/i.exec(out)
      if (!m) {
        throw new Error(`restic backup did not report a saved snapshot id. Output: ${out.slice(-400)}`)
      }
      return { snapshotId: m[1] }
    },

    async check(readData: boolean): Promise<void> {
      const args = readData ? ['check', '--read-data'] : ['check']
      await run(args, { timeoutMs: 30 * 60_000 })
    },

    async restoreSnapshot(snapshotId: string, targetDir: string): Promise<void> {
      await run(['restore', snapshotId, '--target', targetDir], { timeoutMs: 30 * 60_000 })
    },

    listSnapshots: snapshotsJson,
  }
}

/**
 * Run an explicit restic MAINTENANCE command (forget / prune). Exposed only for
 * the retention CLI — the backup and restore flows must never delete snapshots.
 * The caller owns every safety gate; this helper owns only the process surface.
 */
export async function runResticMaintenanceCommand(
  spec: ResticConnectionSpec,
  binary: ResticBinary,
  args: string[],
  opts: { timeoutMs?: number } = {},
): Promise<string> {
  const env = await resolveResticEnv(spec)
  if (!env.ok) throw new Error(env.error)
  return runProcess(binary.bin, args, { env: env.env, timeoutMs: opts.timeoutMs })
}
