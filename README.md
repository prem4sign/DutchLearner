# Dagelijks — Daily Dutch learner

A small local web app with three collapsible lesson sections (10 vocabulary words, Dutch reading with a show/hide English translation, and a grammar point) plus a collapsible history of saved daily lessons.

Speaker buttons use the browser’s built-in Web Speech API with the `nl-NL` language setting, so they do not need a separate API key or speech-service charge. The available Dutch voice depends on the browser and device.

## Start

1. Copy `.env.example` to `.env` in this folder and replace `your_api_key_here` with your OpenAI API key. Keep `.env` private; it is excluded from git.
2. From this folder, run `npm start`.
3. Open [http://localhost:4173](http://localhost:4173).

No packages need to be installed. The first visit each day generates that day’s lesson through the OpenAI Responses API. Reopening the app on the same day reuses the saved lesson. Lessons are stored locally in `data/lessons.json` and appear in the history list.

You can set `OPENAI_API_KEY` in the process environment instead of using `.env`. To use a different model, set `OPENAI_MODEL` in `.env`.

## Deploy on Vercel

Import this GitHub repository as a Vercel project. `vercel.json` explicitly deploys the page assets as static files and `api/today.js` as a Node.js Function. In Vercel project settings, add `OPENAI_API_KEY` under Environment Variables for the environments you use, then redeploy. `OPENAI_MODEL` is optional.

Daily lessons and the learned checkmarks are saved in the browser’s local storage. They stay in that browser on that device and are not synced to other browsers or devices. The OpenAI key stays on the server and is never sent to the browser.
