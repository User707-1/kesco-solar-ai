// Vercel Serverless Function — keeps GEMINI_API_KEY hidden on the backend
export const config = {
  api: {
    bodyParser: {
      sizeLimit: '10mb'
    }
  }
};

export default async function handler(req, res) {
  // Basic health check (never returns the secret key)
  if (req.method === 'GET') {
    const defaultModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
    return res.status(200).json({
      configured: Boolean(process.env.GEMINI_API_KEY),
      model: defaultModel
    });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error: 'GEMINI_API_KEY is not set in Vercel Environment Variables.'
    });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const { action, fileData, mimeType, text, bills, model: reqModel } = body;
    const model = (reqModel && reqModel !== 'custom' ? reqModel : null)
      || process.env.GEMINI_MODEL
      || 'gemini-3.5-flash-lite';

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    let payload;

    if (action === 'extract') {
      const promptText = `You are an expert KESCO (Kanpur Electricity Supply Company, UP, India) net-metering solar electricity bill analyzer.
Extract the following exact fields from this electricity bill and analyze it.
Return ONLY a strict JSON object with these keys:
{
  "month": "YYYY-MM format (e.g. 2026-12), null if not found",
  "consumerId": "account or consumer ID string, empty string if missing",
  "dueDate": "YYYY-MM-DD format, empty string if missing",
  "importInitial": number or null (previous/initial grid import meter reading in kWh),
  "importFinal": number or null (current/final grid import meter reading in kWh),
  "importUnits": number (total grid units imported/consumed; if missing compute importFinal - importInitial),
  "exportInitial": number or null (previous/initial solar export meter reading in kWh),
  "exportFinal": number or null (current/final solar export meter reading in kWh),
  "exportUnits": number (total solar units exported; if missing compute exportFinal - exportInitial),
  "netExchange": number (importUnits - exportUnits; negative means solar surplus),
  "billAmount": number (final payable bill amount in INR),
  "fixedCharge": number or null (fixed/demand charge in INR),
  "confidence": "High" | "Medium" | "Low",
  "analysisSummary": "2 concise sentences analyzing solar offset, net exchange, and payable amount.",
  "flags": ["up to 3 short bullet strings highlighting any discrepancy, carry-forward credit, electricity duty, or reading verification tip"]
}`;

      const parts = [{ text: promptText }];
      if (fileData) {
        parts.push({
          inline_data: {
            mime_type: mimeType || 'application/pdf',
            data: fileData
          }
        });
      } else if (text) {
        parts.push({ text: `RAW BILL TEXT:\n${text}` });
      } else {
        return res.status(400).json({ error: 'Provide either fileData or text.' });
      }

      payload = {
        contents: [{ parts }],
        generationConfig: {
          responseMimeType: 'application/json'
        }
      };
    } else if (action === 'analyze') {
      if (!Array.isArray(bills) || bills.length === 0) {
        return res.status(400).json({ error: 'Provide at least one bill in bills[].' });
      }

      const prompt = `Analyze these monthly KESCO (Kanpur, UP) solar net-metering electricity bills using UPERC FY 2026-27 context (LMV-1 urban slabs: ₹5.50 for 0-150, ₹6.00 for 151-300, ₹6.50 above 300; fixed charge ₹110/kW/month; 1:1 monthly rollover credit).
Give a concise, sharp analysis with:
1. Overall solar offset % & net credit bank summary
2. Any month that looks unusually high or low in import/export/bill amount
3. One practical tip to reduce future bills or use surplus units effectively.
Keep it brief (under 110 words), plain readable HTML paragraphs/bullet list (only <p>, <strong>, <ul>, <li> tags).

DATA:
${JSON.stringify(bills, null, 2)}`;

      payload = {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {}
      };
    } else {
      return res.status(400).json({ error: 'Invalid action. Use "extract" or "analyze".' });
    }

    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await upstream.json();
    if (!upstream.ok) {
      const msg = data?.error?.message || `Gemini API error (HTTP ${upstream.status})`;
      return res.status(upstream.status).json({ error: msg });
    }

    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return res.status(502).json({ error: 'Gemini returned an empty response.' });
    }

    if (action === 'extract') {
      const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned);
      return res.status(200).json({ ok: true, model, result: parsed });
    }

    const cleanHtml = rawText.replace(/```html|```/gi, '').trim();
    return res.status(200).json({ ok: true, model, html: cleanHtml });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Internal server error' });
  }
}
