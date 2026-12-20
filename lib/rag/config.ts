/* The one setting Waleed pastes in to switch on the one-click "Create my
   Google Sheet" button.

   It is a Google OAuth client ID (Google Cloud Console > APIs and services >
   Credentials > Create credentials > OAuth client ID > Web application, with
   https://alevelaccelerators.com added under Authorised JavaScript origins,
   and the Google Drive API and Google Sheets API enabled on the project;
   the Sheets API sets each new sheet to British dates). A client ID is public by
   design: it is safe in the page source and it is NOT a secret key.

   While it is empty the page offers the download instead, which opens in
   Google Sheets in two taps, so the tool works either way. */
export const GOOGLE_CLIENT_ID = '750344670073-4uvo4i477odvk1cvjhrm4f069mc4c58o.apps.googleusercontent.com'

/* Only ever this scope: the app can create its own files and can see nothing
   else in the student's Drive. Do not widen it. */
export const GOOGLE_SCOPE = 'https://www.googleapis.com/auth/drive.file'
