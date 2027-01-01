export default function handler(_req, res) {
  res.status(200).json({
    status: 'ok',
    mode: 'vercel-cloud',
    time: new Date().toISOString(),
  });
}
