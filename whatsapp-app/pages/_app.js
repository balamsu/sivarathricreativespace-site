import Head from 'next/head';
import { BRAND_NAME } from '../lib/brand';

export default function App({ Component, pageProps }) {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <style jsx global>{`
        *, *::before, *::after { box-sizing: border-box; }
        body { margin: 0; }
      `}</style>
      <Head>
        <title>{`${BRAND_NAME} | WhatsApp`}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <header
        style={{
          fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
          fontSize: 16,
          fontWeight: 700,
          color: '#1f2937',
          background: '#fff',
          borderBottom: '1px solid #e6e6ef',
          padding: '14px 24px',
        }}
      >
        {BRAND_NAME}
      </header>
      <div style={{ flex: 1, minWidth: 0 }}>
        <Component {...pageProps} />
      </div>
      <footer style={{ textAlign: 'center', fontSize: 12, color: '#64748b', padding: '12px 0 18px' }}>
        {BRAND_NAME}
      </footer>
    </div>
  );
}
