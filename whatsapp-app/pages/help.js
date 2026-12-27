/**
 * /help
 *
 * Former homepage content.
 */

export default function HelpPage() {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 24 }}>
      <h1>WhatsApp Automation API</h1>
      <p>
        Use the API routes under <code>/api</code>.
      </p>
      <ul>
        <li>
          <code>/api/init</code> – generates/returns instanceId + token
        </li>
        <li>
          <code>/api/login</code> – shows WhatsApp login status / QR requirement
        </li>
        <li>
          <code>/api/send</code> – send message (text or media)
        </li>
        <li>
          <code>/login</code> – simple QR viewer (UI)
        </li>
        <li>
          <code>/status</code> – live connection status (UI)
        </li>
        <li>
          <code>/docs</code> – API documentation (live links)
        </li>
      </ul>
      <p>See README.md for cURL examples.</p>
    </main>
  );
}
