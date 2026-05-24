export default async function handler(req, res) {
  const { url } = req.query;
  
  if (!url || !url.includes('google')) {
    return res.status(400).json({ error: 'URL inválida' });
  }

  try {
    const response = await fetch(url);
    const text = await response.text();
    
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.status(200).send(text);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}
