// ─── OPS-2 S3-compatible remote-readiness tests (hermetic; no network, no real provider) ──
//
// What this suite proves — and what it explicitly does NOT:
//   • S: strict parsing/validation of s3:https://<endpoint>/<bucket>/<prefix>
//     locations (embedded credentials, traversal, query strings, scheme, bucket).
//   • C/F: strict AWS credentials-file parsing (allowed keys only, duplicate/
//     unknown/empty refusals, 0600 permission enforcement, line numbers in
//     errors, secret VALUES never appear in any error text).
//   • E/X: the restic child-process environment contract — the EXACT set of
//     variables that reaches restic; approved AWS variables forwarded from the
//     explicit credentials file only; no unrelated parent secret is ever
//     forwarded; accidental parent AWS variables are refused (fail closed);
//     password policy (RESTIC_PASSWORD_FILE / RESTIC_PASSWORD_COMMAND) is
//     unchanged for local AND S3 repositories.
//   • R: URL credential redaction (rest:// AND https://) still effective.
//
// NOT proven here: real Backblaze B2 connectivity, real remote backup/restore,
// real retention against a provider. Those require separate owner authorization
// (docs/OPS-2-BACKUP-RESTORE.md §6.1). All "endpoints" in this suite are fake
// RFC-2606-style names; all credentials are obviously-fake test literals.

import { describe, it, expect, afterAll } from 'bun:test'
import { mkdtempSync, writeFileSync, rmSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  parseS3Location,
  parseAwsCredentialsText,
  resolveAwsCredentialsFile,
  resolveResticEnv,
  redactRepositoryUrl,
  runResticMaintenanceCommand,
  AWS_CREDENTIALS_ALLOWED_KEYS,
  AWS_INHERIT_FORBIDDEN_VARS,
} from '../../scripts/ops/lib/restic'

const root = mkdtempSync(join(tmpdir(), 'bean-ops2-s3-'))

/**
 * Environment variables injected by the stub's own /bin/sh (working-directory
 * bookkeeping). They contain no secret material and are not forwarded by the
 * toolkit — the exact-set assertions tolerate exactly these, nothing else.
 */
const SHELL_INJECTED_ENV_NAMES = ['PWD', 'OLDPWD', 'SHLVL', '_']

function assertChildEnvNames(names: string[], expected: string[]): void {
  const explained = names.filter((n) => SHELL_INJECTED_ENV_NAMES.includes(n))
  const effective = names.filter((n) => !SHELL_INJECTED_ENV_NAMES.includes(n))
  // every tolerated name must be one of the known shell-injected set (redundant
  // with the filter, but keeps the contract explicit if the list ever changes)
  for (const n of explained) expect(SHELL_INJECTED_ENV_NAMES).toContain(n)
  expect(effective).toEqual(expected)
}

afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

// ─── Helpers ───────────────────────────────────────────────────────────────────

/** Write a file with exact permissions (default 0600). Returns its path. */
function writeFile0600(name: string, content: string, mode = 0o600): string {
  const p = join(root, name)
  writeFileSync(p, content, { mode })
  chmodSync(p, mode)
  return p
}

/**
 * Run fn with selected parent-environment variables set (undefined = remove).
 * Always restores the original environment — no leakage between tests.
 */
async function withParentEnv(
  mods: Record<string, string | undefined>,
  fn: () => Promise<void>,
): Promise<void> {
  const touched = Object.keys(mods)
  const saved = new Map<string, string | undefined>()
  for (const k of touched) saved.set(k, process.env[k])
  try {
    for (const [k, v] of Object.entries(mods)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
    await fn()
  } finally {
    for (const [k, v] of saved) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  }
}

const S3_REPO = 's3:https://s3.us-west-004.backblazeb2.com.example.invalid/bean-edu-test-backups/edu'
const VALID_CREDS = 'AWS_ACCESS_KEY_ID=00112233445566778899aabbcc\nAWS_SECRET_ACCESS_KEY=fakeSecretK001testOnlyNeverReal\n'

// ─── S: S3 location parsing ────────────────────────────────────────────────────

describe('OPS-2 S3 location parsing (parseS3Location)', () => {
  it('S1: valid s3:https:// endpoint + bucket parses (empty prefix)', () => {
    const r = parseS3Location('s3:https://s3.us-west-004.backblazeb2.com.example.invalid/bean-edu-test-backups')
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.parts.endpoint).toBe('s3.us-west-004.backblazeb2.com.example.invalid')
      expect(r.parts.bucket).toBe('bean-edu-test-backups')
      expect(r.parts.prefix).toBe('')
    }
  })

  it('S2: valid location with multi-segment prefix; leading/trailing slashes normalized', () => {
    const r = parseS3Location('s3:https://endpoint.example.invalid/bucket-name/prefix/sub/')
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.parts.bucket).toBe('bucket-name')
      expect(r.parts.prefix).toBe('prefix/sub')
    }
  })

  it('S3: explicit http:// scheme is accepted (documented for explicitly authorized local S3 clones only)', () => {
    const r = parseS3Location('s3:http://localhost.invalid:9000/minio-bucket')
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.parts.endpoint).toBe('localhost.invalid:9000')
  })

  it('S4: embedded credentials in the endpoint URL are REFUSED', () => {
    const r = parseS3Location('s3:https://KEYID:SECRETVAL@endpoint.example.invalid/bucket')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('embedded credentials')
  })

  it('S5: missing URL scheme is refused with the documented format', () => {
    const r = parseS3Location('s3:endpoint.example.invalid/bucket')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('s3:https://<endpoint>/<bucket>/<prefix>')
  })

  it('S6: missing bucket is refused', () => {
    expect(parseS3Location('s3:https://endpoint.example.invalid').ok).toBe(false)
    expect(parseS3Location('s3:https://endpoint.example.invalid/').ok).toBe(false)
  })

  it('S7: "." and ".." path segments are refused (no traversal)', () => {
    expect(parseS3Location('s3:https://endpoint.example.invalid/bucket/../escape').ok).toBe(false)
    expect(parseS3Location('s3:https://endpoint.example.invalid/../bucket').ok).toBe(false)
    expect(parseS3Location('s3:https://endpoint.example.invalid/bucket/./sub').ok).toBe(false)
  })

  it('S8: query strings and fragments are refused', () => {
    expect(parseS3Location('s3:https://endpoint.example.invalid/bucket?x=1').ok).toBe(false)
    expect(parseS3Location('s3:https://endpoint.example.invalid/bucket#frag').ok).toBe(false)
  })

  it('S9: whitespace and @/: characters in bucket/prefix are refused', () => {
    expect(parseS3Location('s3:https://endpoint.example.invalid/buc ket').ok).toBe(false)
    expect(parseS3Location('s3:https://endpoint.example.invalid/buc:ket').ok).toBe(false)
    expect(parseS3Location('s3:https://endpoint.example.invalid/bucket/pre@fix').ok).toBe(false)
  })

  it('S10: non-S3 locations report "not an S3-compatible location" (local/rest:/b2: untouched)', () => {
    for (const repo of ['/tmp/some-local-repo', 'rest:https://host.example.invalid', 'b2:bucket-key']) {
      const r = parseS3Location(repo)
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.error).toContain('not an S3-compatible location')
    }
  })

  it('S11: endpoint host and non-default port are preserved exactly as written (never guessed)', () => {
    const r = parseS3Location('s3:https://s3.eu-central-003.backblazeb2.com.example.invalid:9000/bucket/p')
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.parts.endpoint).toBe('s3.eu-central-003.backblazeb2.com.example.invalid:9000')
  })
})

// ─── C: credentials-file text parsing ──────────────────────────────────────────

describe('OPS-2 AWS credentials-file parsing (parseAwsCredentialsText)', () => {
  it('C1: minimal valid file (access key id + secret) parses; region absent', () => {
    const r = parseAwsCredentialsText(VALID_CREDS)
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.credentials.accessKeyId).toBe('00112233445566778899aabbcc')
      expect(r.credentials.secretAccessKey).toBe('fakeSecretK001testOnlyNeverReal')
      expect(r.credentials.region).toBeUndefined()
    }
  })

  it('C2: optional AWS_DEFAULT_REGION is accepted when present', () => {
    const r = parseAwsCredentialsText(VALID_CREDS + 'AWS_DEFAULT_REGION=us-west-004\n')
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.credentials.region).toBe('us-west-004')
  })

  it('C3: unknown keys are refused; the error names the KEY, never a value', () => {
    const r = parseAwsCredentialsText(VALID_CREDS + 'AWS_SESSION_TOKEN=tok123\n')
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.error).toContain('unknown key "AWS_SESSION_TOKEN"')
      expect(r.error).not.toContain('tok123')
    }
  })

  it('C4: duplicate keys are refused', () => {
    const dup = VALID_CREDS + 'AWS_ACCESS_KEY_ID=anotherkey\n'
    const r = parseAwsCredentialsText(dup)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('duplicate key "AWS_ACCESS_KEY_ID"')
  })

  it('C5: empty values are refused; the error mentions the key name only', () => {
    const r = parseAwsCredentialsText('AWS_ACCESS_KEY_ID=\nAWS_SECRET_ACCESS_KEY=fakeSecretK001testOnlyNeverReal\n')
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.error).toContain('"AWS_ACCESS_KEY_ID" has an empty value')
      expect(r.error).not.toContain('fakeSecretK001')
    }
  })

  it('C6: malformed lines are refused with the line number', () => {
    const r = parseAwsCredentialsText('this line has no separator\n')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('line 1: expected KEY=VALUE')
  })

  it('C7: missing required keys are refused by name', () => {
    const r1 = parseAwsCredentialsText('AWS_SECRET_ACCESS_KEY=fakeSecretK001testOnlyNeverReal\n')
    expect(r1.ok).toBe(false)
    if (!r1.ok) expect(r1.error).toContain('AWS_ACCESS_KEY_ID')
    const r2 = parseAwsCredentialsText('AWS_ACCESS_KEY_ID=00112233445566778899aabbcc\n')
    expect(r2.ok).toBe(false)
    if (!r2.ok) expect(r2.error).toContain('AWS_SECRET_ACCESS_KEY')
  })

  it('C8: blank lines, # comments and CRLF line endings are tolerated', () => {
    const text = '# comment\r\n\r\nAWS_ACCESS_KEY_ID=00112233445566778899aabbcc\r\nAWS_SECRET_ACCESS_KEY=fakeSecretK001testOnlyNeverReal\r\n'
    const r = parseAwsCredentialsText(text)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.credentials.accessKeyId).toBe('00112233445566778899aabbcc')
  })

  it('C9: values containing whitespace or control characters are refused, and the value is never echoed', () => {
    const r = parseAwsCredentialsText('AWS_SECRET_ACCESS_KEY=fake secret with spaces\n')
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.error).toContain('"AWS_SECRET_ACCESS_KEY" contains whitespace')
      expect(r.error).not.toContain('fake secret')
    }
  })

  it('C10: the allowlist is exactly the three documented variables', () => {
    expect([...AWS_CREDENTIALS_ALLOWED_KEYS].sort()).toEqual([
      'AWS_ACCESS_KEY_ID',
      'AWS_DEFAULT_REGION',
      'AWS_SECRET_ACCESS_KEY',
    ])
  })
})

// ─── F: credentials-file on-disk resolution ────────────────────────────────────

describe('OPS-2 AWS credentials-file resolution (resolveAwsCredentialsFile)', () => {
  it('F1: a valid 0600 file resolves', async () => {
    const p = writeFile0600('creds-valid', VALID_CREDS)
    const r = await resolveAwsCredentialsFile(p)
    expect(r.ok).toBe(true)
  })

  it('F2: a group/other-readable file (0644) is refused', async () => {
    const p = writeFile0600('creds-loose', VALID_CREDS, 0o644)
    const r = await resolveAwsCredentialsFile(p)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('too permissive')
  })

  it('F3: a missing file is refused without pretending', async () => {
    const r = await resolveAwsCredentialsFile(join(root, 'does-not-exist'))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('does not exist')
  })
})

// ─── E: child-process environment contract ─────────────────────────────────────

describe('OPS-2 restic child environment (resolveResticEnv) — S3 forwarding and isolation', () => {
  const localRepo = '/tmp/bean-ops2-fake-local-repo'

  it('E1: local repository + no credentials file → NO AWS variable is ever set (local behaviour unchanged)', async () => {
    await withParentEnv({
      AWS_ACCESS_KEY_ID: undefined,
      AWS_SECRET_ACCESS_KEY: undefined,
      AWS_DEFAULT_REGION: undefined,
      RESTIC_PASSWORD: undefined,
    }, async () => {
      const pw = writeFile0600('pw-local', 'local-repo-password\n')
      const r = await resolveResticEnv({ repository: localRepo, passwordFile: pw })
      expect(r.ok).toBe(true)
      if (r.ok) {
        expect(Object.keys(r.env).filter((k) => k.startsWith('AWS_'))).toEqual([])
        expect(r.env.RESTIC_REPOSITORY).toBe(localRepo)
        expect(r.env.RESTIC_PASSWORD_FILE).toBe(pw)
      }
    })
  })

  it('E2: S3 repository + explicit credentials file → child env is EXACTLY the documented key set', async () => {
    await withParentEnv({
      AWS_ACCESS_KEY_ID: undefined,
      AWS_SECRET_ACCESS_KEY: undefined,
      AWS_DEFAULT_REGION: undefined,
      RESTIC_PASSWORD: undefined,
    }, async () => {
      const creds = writeFile0600('creds-e2', VALID_CREDS + 'AWS_DEFAULT_REGION=us-west-004\n')
      const pw = writeFile0600('pw-e2', 'repo-password\n')
      const r = await resolveResticEnv({ repository: S3_REPO, passwordFile: pw, credentialsFile: creds })
      expect(r.ok).toBe(true)
      if (r.ok) {
        expect(Object.keys(r.env).sort()).toEqual([
          'AWS_ACCESS_KEY_ID',
          'AWS_DEFAULT_REGION',
          'AWS_SECRET_ACCESS_KEY',
          'HOME',
          'PATH',
          'RESTIC_PASSWORD_FILE',
          'RESTIC_REPOSITORY',
          'TMPDIR',
        ])
        expect(r.env.AWS_ACCESS_KEY_ID).toBe('00112233445566778899aabbcc')
        expect(r.env.AWS_DEFAULT_REGION).toBe('us-west-004')
      }
    })
  })

  it('E3: S3 repository WITHOUT a credentials file is refused (no ambient credential fallback)', async () => {
    await withParentEnv({
      AWS_ACCESS_KEY_ID: undefined,
      AWS_SECRET_ACCESS_KEY: undefined,
      RESTIC_PASSWORD: undefined,
    }, async () => {
      const pw = writeFile0600('pw-e3', 'repo-password\n')
      const r = await resolveResticEnv({ repository: S3_REPO, passwordFile: pw })
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.error).toContain('require an explicit AWS credentials file')
    })
  })

  it('E4: a credentials file with a NON-S3 repository is refused', async () => {
    await withParentEnv({ RESTIC_PASSWORD: undefined }, async () => {
      const creds = writeFile0600('creds-e4', VALID_CREDS)
      const pw = writeFile0600('pw-e4', 'repo-password\n')
      const r = await resolveResticEnv({ repository: localRepo, passwordFile: pw, credentialsFile: creds })
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.error).toContain('only applies to S3-compatible repositories')
    })
  })

  it('E5: parent env carrying AWS_ACCESS_KEY_ID is REFUSED (accidental inheritance rejected; value never leaked)', async () => {
    await withParentEnv({
      AWS_ACCESS_KEY_ID: 'PARENTACCIDENTALKEY001',
      AWS_SECRET_ACCESS_KEY: undefined,
      RESTIC_PASSWORD: undefined,
    }, async () => {
      const creds = writeFile0600('creds-e5', VALID_CREDS)
      const pw = writeFile0600('pw-e5', 'repo-password\n')
      const r = await resolveResticEnv({ repository: S3_REPO, passwordFile: pw, credentialsFile: creds })
      expect(r.ok).toBe(false)
      if (!r.ok) {
        expect(r.error).toContain('AWS_ACCESS_KEY_ID')
        expect(r.error).not.toContain('PARENTACCIDENTALKEY001')
      }
    })
  })

  it('E6: ANY credential-bearing AWS variable in the parent env is refused for S3 (fail-closed list)', async () => {
    const creds = writeFile0600('creds-e6', VALID_CREDS)
    const pw = writeFile0600('pw-e6', 'repo-password\n')
    for (const v of AWS_INHERIT_FORBIDDEN_VARS) {
      await withParentEnv({ [v]: 'x', RESTIC_PASSWORD: undefined }, async () => {
        const r = await resolveResticEnv({ repository: S3_REPO, passwordFile: pw, credentialsFile: creds })
        expect(r.ok).toBe(false)
        if (!r.ok) expect(r.error).toContain(v)
      })
    }
  })

  it('E7: an unrelated parent secret is NEVER forwarded to the child env (S3 and local)', async () => {
    await withParentEnv({
      SECRET_DECOY_DO_NOT_FORWARD: 'decoy-value-xyz',
      GITHUB_TOKEN: 'gh-decoy-token',
      RESTIC_PASSWORD: undefined,
    }, async () => {
      const creds = writeFile0600('creds-e7', VALID_CREDS)
      const pw = writeFile0600('pw-e7', 'repo-password\n')
      const s3 = await resolveResticEnv({ repository: S3_REPO, passwordFile: pw, credentialsFile: creds })
      expect(s3.ok).toBe(true)
      if (s3.ok) {
        expect(s3.env.SECRET_DECOY_DO_NOT_FORWARD).toBeUndefined()
        expect(s3.env.GITHUB_TOKEN).toBeUndefined()
      }
      const local = await resolveResticEnv({ repository: localRepo, passwordFile: pw })
      expect(local.ok).toBe(true)
      if (local.ok) {
        expect(local.env.SECRET_DECOY_DO_NOT_FORWARD).toBeUndefined()
        expect(local.env.GITHUB_TOKEN).toBeUndefined()
      }
    })
  })

  it('E8: password policy is unchanged for S3 repositories (loose file, both sources, bare RESTIC_PASSWORD all refused)', async () => {
    await withParentEnv({
      AWS_ACCESS_KEY_ID: undefined,
      AWS_SECRET_ACCESS_KEY: undefined,
      RESTIC_PASSWORD: undefined,
    }, async () => {
      const creds = writeFile0600('creds-e8', VALID_CREDS)
      const loosePw = writeFile0600('pw-e8-loose', 'pw\n', 0o644)
      const r1 = await resolveResticEnv({ repository: S3_REPO, passwordFile: loosePw, credentialsFile: creds })
      expect(r1.ok).toBe(false)
      if (!r1.ok) expect(r1.error).toContain('too permissive')

      const goodPw = writeFile0600('pw-e8-good', 'pw\n')
      const r2 = await resolveResticEnv({
        repository: S3_REPO,
        passwordFile: goodPw,
        passwordCommand: 'echo pw',
        credentialsFile: creds,
      })
      expect(r2.ok).toBe(false)
      if (!r2.ok) expect(r2.error).toContain('exactly one password source')

      await withParentEnv({ RESTIC_PASSWORD: 'bare-password' }, async () => {
        const r3 = await resolveResticEnv({ repository: S3_REPO, passwordFile: goodPw, credentialsFile: creds })
        expect(r3.ok).toBe(false)
        if (!r3.ok) expect(r3.error).toContain('RESTIC_PASSWORD')
      })
    })
  })
})

// ─── R: redaction ──────────────────────────────────────────────────────────────

describe('OPS-2 error redaction (redactRepositoryUrl)', () => {
  it('R1: credentials embedded in an https:// URL are redacted', () => {
    const out = redactRepositoryUrl('failed to reach https://keyid:supersecret@endpoint.example.invalid/bucket: timeout')
    expect(out).not.toContain('supersecret')
    expect(out).not.toContain('keyid')
    expect(out).toContain('https://***:***@endpoint.example.invalid/bucket')
  })

  it('R2: rest:// redaction still effective (regression)', () => {
    const out = redactRepositoryUrl('rest:https://u:p@host.example.invalid/repo failed')
    expect(out).not.toContain('p@host')
    expect(out).toContain('***:***@')
  })
})

// ─── X: end-to-end child-process proof via a stub restic binary ────────────────
//
// The stub prints ONLY the NAMES of the environment variables it received
// (never values) — proving precisely which variables reach the restic child.

describe('OPS-2 restic child process env (stub binary, end-to-end)', () => {
  const stub = join(root, 'restic-stub-envnames')
  writeFileSync(
    stub,
    '#!/bin/sh\n# prints env variable NAMES only — never values\nenv | sed \'s/=.*$//\' | LC_ALL=C sort\n',
    { mode: 0o755 },
  )
  chmodSync(stub, 0o755)
  const binary = { bin: stub, version: '0.18.0-stub' }

  it('X1: S3 repository → the restic child receives EXACTLY the approved variable set', async () => {
    await withParentEnv({
      SECRET_DECOY_DO_NOT_FORWARD: 'decoy-xyz',
      AWS_ACCESS_KEY_ID: undefined,
      AWS_SECRET_ACCESS_KEY: undefined,
      AWS_DEFAULT_REGION: undefined,
      RESTIC_PASSWORD: undefined,
    }, async () => {
      const creds = writeFile0600('creds-x1', VALID_CREDS + 'AWS_DEFAULT_REGION=us-west-004\n')
      const pw = writeFile0600('pw-x1', 'repo-password\n')
      const out = await runResticMaintenanceCommand(
        { repository: S3_REPO, passwordFile: pw, credentialsFile: creds },
        binary,
        ['probe'],
      )
      const names = out.trim().split('\n')
      assertChildEnvNames(names, [
        'AWS_ACCESS_KEY_ID',
        'AWS_DEFAULT_REGION',
        'AWS_SECRET_ACCESS_KEY',
        'HOME',
        'PATH',
        'RESTIC_PASSWORD_FILE',
        'RESTIC_REPOSITORY',
        'TMPDIR',
      ])
      expect(names.join('\n')).not.toContain('SECRET_DECOY_DO_NOT_FORWARD')
    })
  })

  it('X2: local repository → the restic child receives NO AWS variables and no parent secrets', async () => {
    await withParentEnv({
      SECRET_DECOY_DO_NOT_FORWARD: 'decoy-xyz',
      AWS_ACCESS_KEY_ID: undefined,
      RESTIC_PASSWORD: undefined,
    }, async () => {
      const pw = writeFile0600('pw-x2', 'repo-password\n')
      const out = await runResticMaintenanceCommand(
        { repository: '/tmp/bean-ops2-fake-local-repo-stub', passwordFile: pw },
        binary,
        ['probe'],
      )
      const names = out.trim().split('\n')
      assertChildEnvNames(names, ['HOME', 'PATH', 'RESTIC_PASSWORD_FILE', 'RESTIC_REPOSITORY', 'TMPDIR'])
      expect(names.join('\n')).not.toContain('SECRET_DECOY_DO_NOT_FORWARD')
    })
  })
})
