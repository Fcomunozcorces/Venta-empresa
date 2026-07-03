// netlify/functions/coach.js
// Proxy a la API de Anthropic para el diagnóstico "Ovidator" de desempeño de vendedores.
// Requiere variable de entorno ANTHROPIC_API_KEY. Modelo configurable con COACH_MODEL.
// Pensado para el free tier de Netlify (respuesta < 10s) → por defecto Haiku.

const MODEL = process.env.COACH_MODEL || "claude-haiku-4-5-20251001";

exports.handler = async (event) => {
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers, body: "" };
  if (event.httpMethod !== "POST") return { statusCode: 405, headers, body: JSON.stringify({ error: "Método no permitido" }) };
  if (!process.env.ANTHROPIC_API_KEY) return { statusCode: 500, headers, body: JSON.stringify({ error: "Falta ANTHROPIC_API_KEY en Netlify" }) };

  let d;
  try { d = JSON.parse(event.body || "{}"); }
  catch { return { statusCode: 400, headers, body: JSON.stringify({ error: "JSON inválido" }) }; }

  const system =
    "Eres Ovidator, el asistente de inteligencia comercial de Ferretería Oviedo (Chile). " +
    "Analizas el desempeño de un vendedor de venta empresa (clientes a terreno, cuenta corriente, cobertura). " +
    "Escribe en español de Chile, tono directo y profesional, para que un jefe comercial lo use en una reunión 1:1 con el vendedor. " +
    "Sé concreto y accionable; usa los números que te entregan (montos en pesos chilenos). No inventes datos que no estén en el payload. " +
    "Principio rector: el negocio vive del MARGEN (contribución), no de la venta. Prioriza la lectura de contribución por sobre el volumen. " +
    "Estructura la respuesta en markdown con exactamente estas secciones y encabezados: " +
    "'## Lectura general' (2-3 frases sobre cómo viene la gestión año contra año, mencionando venta y margen), " +
    "'## Fortalezas' (viñetas), " +
    "'## Contribución y concentración' (2-3 frases: de dónde viene el margen —clientes y productos clave— y qué tan concentrado está según la regla 80/20; advierte si depende de muy pocos clientes o SKU, y menciona clientes de alto volumen pero bajo margen si los hay en 'clientesAltoVolumenBajoMargen'), " +
    "'## Focos de atención' (viñetas; incluye margen bajo, concentración/riesgo, devoluciones o caída de clientes si aplica), " +
    "'## Cartera' (1-2 frases sobre nuevos vs. fuga vs. seguimiento, nombrando 1-2 clientes clave a recuperar por monto), " +
    "'## Plan para la próxima reunión' (3 a 5 acciones puntuales y medibles, con foco en subir contribución). " +
    "Máximo ~360 palabras en total.";

  const prompt = "Datos del vendedor (JSON):\n```json\n" + JSON.stringify(d, null, 2) + "\n```\n" +
    "Genera el diagnóstico siguiendo la estructura indicada. 'actual' es el período en curso y 'previo' el mismo tramo del año anterior. " +
    "'enFuga' = clientes que compraban el año anterior y aún no compran este año. " +
    "'concentracion' resume la regla 80/20 (cuántos clientes/SKU explican el 80% de venta y de margen; menor número = más concentrado y más riesgo). " +
    "'topMargenClientes' y 'topMargenProductos' son las principales fuentes de contribución. " +
    "'clientesAltoVolumenBajoMargen' son clientes que venden harto pero dejan poco margen respecto al promedio del vendedor ('margenPctVendedor').";

  try {
    const resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 900,
        system,
        messages: [{ role: "user", content: prompt }],
      }),
    });

    const data = await resp.json();
    if (!resp.ok) {
      return { statusCode: resp.status, headers, body: JSON.stringify({ error: data?.error?.message || "Error de la API" }) };
    }
    const text = (data.content || []).filter(b => b.type === "text").map(b => b.text).join("\n").trim();
    return { statusCode: 200, headers, body: JSON.stringify({ text, model: MODEL }) };
  } catch (e) {
    return { statusCode: 502, headers, body: JSON.stringify({ error: String(e) }) };
  }
};
