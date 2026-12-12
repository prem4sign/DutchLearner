function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

export default async function handler(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).json({ error: 'Method not allowed.' });
  }

  const date = request.query?.date;
  if (!validDate(date)) return response.status(400).json({ error: 'A valid local date is required.' });

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return response.status(503).json({ error: 'Add OPENAI_API_KEY to the Vercel project environment variables, then redeploy.' });

  const topics = String(request.query?.topics || '').split('|').filter(Boolean).slice(0, 10);
  const prompt = `Create a fresh Dutch lesson for ${date} for an English-speaking beginner at A1–A2 level. Avoid repeating these recent topics: ${topics.join('; ') || 'none yet'}. Return only a JSON object with this exact shape:
{
  "topic": "short lesson theme",
  "vocabulary": [{"dutch":"...","english":"...","partOfSpeech":"...","example":"short Dutch example","exampleTranslation":"English translation"}],
  "reading": {"title":"...","dutch":"a short natural Dutch paragraph of 4–6 sentences","english":"accurate English translation"},
  "grammar": {"title":"one beginner-friendly grammar point","explanation":"clear English explanation","examples":[{"dutch":"...","english":"..."},{"dutch":"...","english":"..."},{"dutch":"...","english":"..."}]}
}
Include exactly 10 useful vocabulary items. Keep Dutch idiomatic, translations accurate, and examples suitable for beginners. Make the grammar explanation practical and concise.`;

  try {
    const apiResponse = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || 'gpt-6.2-astra',
        input: prompt,
        text: { format: { type: 'json_object' } },
      }),
    });
    const payload = await apiResponse.json();
    if (!apiResponse.ok) {
      console.error('OpenAI lesson request failed:', apiResponse.status, payload.error?.message || 'Unknown API error');
      return response.status(502).json({ error: 'OpenAI could not generate today’s lesson. Check the Vercel function logs for details.' });
    }
    const output = payload.output_text || payload.output?.flatMap((item) => item.content || []).find((item) => item.type === 'output_text')?.text;
    if (!output) throw new Error('The model returned no lesson text.');
    const lesson = JSON.parse(output);
    if (!Array.isArray(lesson.vocabulary) || lesson.vocabulary.length !== 10 || !lesson.reading?.dutch || !lesson.grammar?.title) {
      throw new Error('The generated lesson was incomplete.');
    }
    response.setHeader('Cache-Control', 'no-store');
    return response.status(200).json({ ...lesson, date, learned: false });
  } catch (error) {
    console.error('Lesson generation failed:', error.message);
    return response.status(502).json({ error: 'Could not prepare today’s lesson. Check the Vercel function logs and try again.' });
  }
}
