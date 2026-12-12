import http from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(root, 'data');
const lessonsFile = path.join(dataDir, 'lessons.json');

// Load a local .env without a dependency. The file is ignored by git.
try {
  const envFile = await readFile(path.join(root, '.env'), 'utf8');
  for (const line of envFile.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
} catch {}

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

async function loadLessons() {
  try {
    return JSON.parse(await readFile(lessonsFile, 'utf8'));
  } catch {
    return {};
  }
}

async function saveLesson(date, lesson) {
  await mkdir(dataDir, { recursive: true });
  const lessons = await loadLessons();
  lessons[date] = lesson;
  await writeFile(lessonsFile, JSON.stringify(lessons, null, 2), 'utf8');
}

function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

async function generateLesson(date, history) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    const error = new Error('Add your OpenAI API key to the .env file, then restart the app.');
    error.status = 503;
    throw error;
  }

  const recentTopics = Object.values(history).slice(-10).map((item) => item?.topic).filter(Boolean);
  const prompt = `Create a fresh Dutch lesson for ${date} for an English-speaking beginner at A1–A2 level. Avoid repeating these recent topics: ${recentTopics.join('; ') || 'none yet'}. Return only a JSON object with this exact shape:
{
  "topic": "short lesson theme",
  "vocabulary": [{"dutch":"...","english":"...","partOfSpeech":"...","example":"short Dutch example","exampleTranslation":"English translation"}],
  "reading": {"title":"...","dutch":"a short natural Dutch paragraph of 4–6 sentences","english":"accurate English translation"},
  "grammar": {"title":"one beginner-friendly grammar point","explanation":"clear English explanation","examples":[{"dutch":"...","english":"..."},{"dutch":"...","english":"..."},{"dutch":"...","english":"..."}]}
}
Include exactly 10 useful vocabulary items. Keep Dutch idiomatic, translations accurate, and examples suitable for beginners. Make the grammar explanation practical and concise.`;

  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || 'gpt-6.2-astra',
      input: prompt,
      text: { format: { type: 'json_object' } },
    }),
  });
  const payload = await response.json();
  if (!response.ok) {
    const error = new Error(payload.error?.message || `OpenAI request failed (${response.status}).`);
    error.status = response.status === 401 ? 502 : 502;
    throw error;
  }
  const output = payload.output_text || payload.output?.flatMap((item) => item.content || []).find((item) => item.type === 'output_text')?.text;
  if (!output) throw new Error('The model returned no lesson text. Please try again.');
  const lesson = JSON.parse(output);
  if (!Array.isArray(lesson.vocabulary) || lesson.vocabulary.length !== 10 || !lesson.reading?.dutch || !lesson.grammar?.title) {
    throw new Error('The generated lesson was incomplete. Please try again.');
  }
  return { ...lesson, date };
}

async function readBody(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 1_000_000) throw new Error('Request too large.');
  }
  return body ? JSON.parse(body) : {};
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Cache-Control', 'no-store');

  try {
    if (request.method === 'GET' && url.pathname === '/api/history') {
      const lessons = await loadLessons();
      response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify(Object.values(lessons).sort((a, b) => b.date.localeCompare(a.date))));
      return;
    }

    if (request.method === 'GET' && url.pathname === '/api/today') {
      const date = url.searchParams.get('date');
      if (!validDate(date)) throw Object.assign(new Error('A valid local date is required.'), { status: 400 });
      const lessons = await loadLessons();
      if (lessons[date]) {
        response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        response.end(JSON.stringify(lessons[date]));
        return;
      }
      const lesson = await generateLesson(date, lessons);
      await saveLesson(date, lesson);
      response.writeHead(201, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify(lesson));
      return;
    }

    if (request.method === 'POST' && url.pathname === '/api/learned') {
      const body = await readBody(request);
      if (!validDate(body.date) || typeof body.learned !== 'boolean') {
        throw Object.assign(new Error('A valid date and learned value are required.'), { status: 400 });
      }
      const lessons = await loadLessons();
      if (!lessons[body.date]) throw Object.assign(new Error('That lesson was not found in history.'), { status: 404 });
      lessons[body.date].learned = body.learned;
      await mkdir(dataDir, { recursive: true });
      await writeFile(lessonsFile, JSON.stringify(lessons, null, 2), 'utf8');
      response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify(lessons[body.date]));
      return;
    }

    if (request.method === 'POST' && url.pathname === '/api/generate') {
      const body = await readBody(request);
      if (!validDate(body.date)) throw Object.assign(new Error('A valid local date is required.'), { status: 400 });
      const lessons = await loadLessons();
      const lesson = await generateLesson(body.date, lessons);
      await saveLesson(body.date, lesson);
      response.writeHead(201, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify(lesson));
      return;
    }

    const requestedPath = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
    if (!['/index.html', '/app.js', '/styles.css'].includes(requestedPath)) throw Object.assign(new Error('Not found.'), { status: 404 });
    const filePath = path.join(root, requestedPath.slice(1));
    const content = await readFile(filePath);
    response.writeHead(200, { 'Content-Type': mimeTypes[path.extname(filePath)] || 'application/octet-stream' });
    response.end(content);
  } catch (error) {
    response.writeHead(error.status || 500, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify({ error: error.message || 'Something went wrong.' }));
  }
});

const port = Number(process.env.PORT || 4173);
server.listen(port, 'localhost', () => {
  console.log(`Daily Dutch is ready at http://localhost:${port}`);
});
