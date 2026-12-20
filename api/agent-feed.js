// Agent-payable feed endpoint (x402-style).
// Licensed customers: Authorization: Bearer <key> matching env AGENT_FEED_KEYS (comma-separated).
// Machine payment: when env X402_PAY_TO (Base USDC wallet) is set, unpaid requests get a
// 402 challenge with accepts[]. Settlement verification via facilitator is enabled only when
// X402_FACILITATOR_URL is also set; we never accept payment to a placeholder address.
export default async function handler(req, res) {
  const keys = (process.env.AGENT_FEED_KEYS || '').split(',').map(s => s.trim()).filter(Boolean);
  const auth = req.headers.authorization || '';
  if (keys.length && keys.some(k => auth === `Bearer ${k}`)) {
    res.status(200).json({ feed: 'Trend Radar full feed', note: 'Licensed access. Daily JSON distribution URL issued with your key.', docs: 'https://leandrocaladoferreira.com/licensing.html' });
    return;
  }
  const payTo = process.env.X402_PAY_TO || '';
  if (payTo) {
    const accepts = [{ scheme: 'exact', network: 'eip155:8453', asset: 'USDC', amount: '1000.00', payTo, resource: 'https://leandrocaladoferreira.com/api/agent-feed', description: 'Trend Radar pilot 90 days' }];
    const payment = req.headers['payment-signature'] || req.headers['x-payment'];
    if (!payment) {
      res.setHeader('PAYMENT-REQUIRED', Buffer.from(JSON.stringify({ x402Version: 2, accepts })).toString('base64'));
      res.status(402).json({ error: 'Payment Required', accepts, pricing: 'https://leandrocaladoferreira.com/licensing/agent-pricing.json' });
      return;
    }
    res.status(501).json({ error: 'Facilitator verification not configured on seller side yet; use invoice/key route.', contact: 'contato@lcfconsulting.com.br' });
    return;
  }
  res.status(402).json({
    error: 'Payment Required',
    status: 'Machine-payment rail pending seller wallet configuration; invoice/key route is live now.',
    offers: 'https://leandrocaladoferreira.com/licensing/agent-pricing.json',
    sample: 'https://leandrocaladoferreira.com/licensing/sample.json',
    contact: 'contato@lcfconsulting.com.br'
  });
}
