import { Head, Html, Main, NextScript } from 'next/document';

import { allPreferences } from '../preferences/preferences.js';
import { preferenceInitScript } from '../preferences/document-preference.js';

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
      </Head>
      <body>
        {/* Applies the stored theme and sidebar state before the first paint. */}
        <script dangerouslySetInnerHTML={{ __html: preferenceInitScript(allPreferences) }} />
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
