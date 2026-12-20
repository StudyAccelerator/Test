/* Puts the finished spreadsheet into the student's own Google Drive as a
   native Google Sheet. The browser asks Google for a short-lived token with
   the narrowest Drive permission there is (create files, see nothing else),
   uploads the .xlsx and asks Drive to convert it. Nothing passes through our
   site and nothing is stored by us. */

import { GOOGLE_CLIENT_ID, GOOGLE_SCOPE } from './config'
import { XLSX_MIME } from './xlsx'

interface TokenResponse {
  access_token?: string
  error?: string
  error_description?: string
}
interface TokenClient {
  requestAccessToken: (options?: { prompt?: string }) => void
}
interface GoogleIdentity {
  accounts: {
    oauth2: {
      initTokenClient: (config: {
        client_id: string
        scope: string
        callback: (response: TokenResponse) => void
        error_callback?: (error: { type?: string; message?: string }) => void
      }) => TokenClient
    }
  }
}

const GIS_SRC = 'https://accounts.google.com/gsi/client'
let loading: Promise<void> | null = null

export function googleEnabled(): boolean {
  return GOOGLE_CLIENT_ID.trim().length > 0
}

/* Load Google's sign-in script ahead of the click: the permission pop-up has
   to open straight from the button press or browsers block it. */
export function preloadGoogle(): Promise<void> {
  if (typeof window === 'undefined' || !googleEnabled()) return Promise.resolve()
  if ((window as unknown as { google?: GoogleIdentity }).google?.accounts?.oauth2) return Promise.resolve()
  if (!loading) {
    loading = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = GIS_SRC
      script.async = true
      script.onload = () => resolve()
      script.onerror = () => {
        loading = null
        reject(new Error('Google sign-in could not load'))
      }
      document.head.appendChild(script)
    })
  }
  return loading
}

export function googleReady(): boolean {
  return typeof window !== 'undefined' && !!(window as unknown as { google?: GoogleIdentity }).google?.accounts?.oauth2
}

/* Must be called directly from the click handler. */
export function requestToken(): Promise<string> {
  return new Promise((resolve, reject) => {
    const google = (window as unknown as { google?: GoogleIdentity }).google
    if (!google?.accounts?.oauth2) {
      reject(new Error('Google sign-in has not loaded yet'))
      return
    }
    const client = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID.trim(),
      scope: GOOGLE_SCOPE,
      callback: (response) => {
        if (response.access_token) resolve(response.access_token)
        else reject(new Error(response.error_description || response.error || 'Google did not give permission'))
      },
      /* popup_closed: the student closed Google's window, so just stop.
         popup_failed_to_open: the browser blocked the window, which is a
         browser setting, not a school account refusal, so it gets its own
         message. */
      error_callback: (error) =>
        reject(
          new Error(
            error.type === 'popup_closed'
              ? 'closed'
              : error.type === 'popup_failed_to_open'
                ? 'blocked'
                : error.message || 'Google sign-in was cancelled',
          ),
        ),
    })
    client.requestAccessToken()
  })
}

export interface CreatedSheet {
  id: string
  url: string
}

export async function uploadAsGoogleSheet(token: string, title: string, xlsx: Uint8Array): Promise<CreatedSheet> {
  const boundary = 'rag' + Math.random().toString(36).slice(2) + Date.now().toString(36)
  const metadata = JSON.stringify({ name: title, mimeType: 'application/vnd.google-apps.spreadsheet' })
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`,
    `--${boundary}\r\nContent-Type: ${XLSX_MIME}\r\n\r\n`,
    xlsx as BlobPart,
    `\r\n--${boundary}--`,
  ])
  const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  })
  if (!response.ok) {
    let detail = ''
    try {
      detail = ((await response.json()) as { error?: { message?: string } }).error?.message || ''
    } catch {}
    throw new Error(detail || `Google Drive answered ${response.status}`)
  }
  const file = (await response.json()) as { id: string; webViewLink?: string }
  await setBritishDates(token, file.id)
  return { id: file.id, url: file.webViewLink || `https://docs.google.com/spreadsheets/d/${file.id}/edit` }
}

/* A new Google Sheet takes the student's account locale, and an American one
   reads 05/01/27 as 1 May. The sheet was made by this app, so the same narrow
   drive.file permission lets it set the sheet to United Kingdom dates and
   London time. Best effort: if Google refuses, the sheet still works and its
   own red warning line tells the student the one setting to change. */
async function setBritishDates(token: string, id: string): Promise<void> {
  try {
    await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}:batchUpdate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requests: [
          {
            updateSpreadsheetProperties: {
              properties: { locale: 'en_GB', timeZone: 'Europe/London' },
              fields: 'locale,timeZone',
            },
          },
        ],
      }),
    })
  } catch {}
}
