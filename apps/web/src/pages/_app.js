import '../styles/tokens.css';
import '../styles/globals.css';

import { ToastProvider } from '../components/toast/toast-provider.js';

export default function App({ Component, pageProps }) {
  return (
    <ToastProvider>
      <Component {...pageProps} />
    </ToastProvider>
  );
}
