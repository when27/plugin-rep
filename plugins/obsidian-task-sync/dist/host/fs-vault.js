// Filesystem & vault containment primitives for obsidian-task-sync.

import { createHash, randomUUID } from 'node:crypto'
import { lstat, readFile, realpath, rename, stat, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

export const MAX_FILE_BYTES = 2 * 1024 * 1024

export class HttpError extends Error {
  constructor(status, code, message, details = {}) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

export function revisionOf(content) {
  return createHash('sha1').update(content).digest('hex').slice(0, 20)
}

export function hasControlChars(value) {
  return /[\x00-\x1f]/.test(value)
}

export function isInsideRoot(root, candidate) {
  const rel = path.relative(root, candidate)
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel)
}

export async function requireRoot(rawRoot) {
  if (typeof rawRoot !== 'string') {
    throw new HttpError(400, 'invalid-root', 'Choose the absolute path of an Obsidian folder')
  }
  const trimmed = rawRoot.trim()
  if (trimmed.length === 0 || trimmed.length > 4096 || trimmed.includes('\0')) {
    throw new HttpError(400, 'invalid-root', 'The folder path is empty or invalid')
  }
  if (!path.isAbsolute(trimmed)) {
    throw new HttpError(400, 'invalid-root', 'The Obsidian folder path must be absolute')
  }
  const resolved = path.resolve(trimmed)
  try {
    // Normalize Windows 8.3 segments to their long form so libuv fs.watch matches.
    const root = await realpath(resolved)
    const info = await stat(root)
    if (!info.isDirectory()) {
      throw new HttpError(400, 'vault-not-directory', 'That path is a file, not a folder')
    }
    return root
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw new HttpError(404, 'vault-missing', 'That folder does not exist')
  }
}

/**
 * Verify a candidate file path stays inside `root` even across symlinks.
 * Returns `lstat` info when the file exists, or `null` when it does not.
 */
export async function inspectContainedFile(root, full, notRegularMsg = 'Not a regular file') {
  if (!isInsideRoot(root, full)) {
    throw new HttpError(400, 'invalid-file', 'The file must live inside the Obsidian folder')
  }
  let linkInfo
  try {
    linkInfo = await lstat(full)
  } catch (error) {
    if (error?.code === 'ENOENT') {
      const parentReal = await realpath(path.dirname(full))
      if (parentReal !== root && !isInsideRoot(root, parentReal)) {
        throw new HttpError(400, 'invalid-file', 'The file must live inside the Obsidian folder')
      }
      return null
    }
    throw error
  }
  // Resolve every segment, not just the last: with nested checklist folders a
  // symlinked or junctioned *directory* on the way could otherwise lead outside.
  const targetReal = await realpath(full)
  if (!isInsideRoot(root, targetReal)) {
    throw new HttpError(
      400,
      'invalid-file',
      linkInfo.isSymbolicLink()
        ? 'Symlinks pointing outside the Obsidian folder are blocked'
        : 'The file must live inside the Obsidian folder',
    )
  }
  const info = await stat(full)
  if (!info.isFile()) {
    throw new HttpError(400, 'invalid-file', notRegularMsg)
  }
  return info
}

export async function readBoundedFile(root, full, options = {}) {
  const {
    missingMessage = 'That file does not exist yet',
    notRegularMessage = 'Not a regular file',
    tooLargeMessage = 'The file is larger than 2 MB',
    readFailedMessage = 'The file could not be read',
  } = options
  let info
  try {
    info = await inspectContainedFile(root, full, notRegularMessage)
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw new HttpError(404, 'missing-file', missingMessage)
  }
  if (info === null) {
    throw new HttpError(404, 'missing-file', missingMessage)
  }
  if (info.size > MAX_FILE_BYTES) {
    throw new HttpError(413, 'file-too-large', tooLargeMessage)
  }
  let content
  try {
    content = await readFile(full, 'utf8')
  } catch {
    throw new HttpError(500, 'read-failed', readFailedMessage)
  }
  return { content, info, revision: revisionOf(content) }
}

const RETRYABLE_RENAME = new Set(['EPERM', 'EBUSY', 'EACCES'])

export async function atomicWrite(full, content, failureMessage = 'The file could not be written') {
  const directory = path.dirname(full)
  const temporary = path.join(directory, `.obsidian-task-sync-${randomUUID()}.tmp`)
  try {
    await writeFile(temporary, content, 'utf8')
    for (let attempt = 0; ; attempt += 1) {
      try {
        await rename(temporary, full)
        return
      } catch (error) {
        if (!RETRYABLE_RENAME.has(error?.code) || attempt >= 4) throw error
        await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1)))
      }
    }
  } catch {
    try {
      await unlink(temporary)
    } catch {
      // Nothing to clean up.
    }
    throw new HttpError(500, 'write-failed', failureMessage)
  }
}

export function sanitizeName(raw, fallback, maxLen) {
  const cleaned = String(raw ?? '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen)
    .replace(/[. ]+$/g, '')
  return cleaned.length > 0 ? cleaned : fallback
}
