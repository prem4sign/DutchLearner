const $ = (selector) => document.querySelector(selector);
const date = new Date();
const dateKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const lessonsStorageKey = 'dagelijks-lessons-v1';
let activeLesson = null;
let activeSpeechButton = null;

$('#lesson-date').textContent = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase();

const savedTheme = localStorage.getItem('dagelijks-theme');
const initialTheme = savedTheme || 'dark';
document.body.dataset.theme = initialTheme;

function updateThemeControl() {
  const isDark = document.body.dataset.theme === 'dark';
  $('#theme-label').textContent = isDark ? 'LIGHT MODE' : 'DARK MODE';
  $('#theme-toggle').setAttribute('aria-label', `Switch to ${isDark ? 'light' : 'dark'} mode`);
  $('.theme-icon').textContent = isDark ? '☀' : '☾';
}
updateThemeControl();

$('#theme-toggle').addEventListener('click', () => {
  document.body.dataset.theme = document.body.dataset.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('dagelijks-theme', document.body.dataset.theme);
  updateThemeControl();
});

function escapeHTML(value = '') {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

const speakerIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4Z"></path><path d="M16 9a5 5 0 0 1 0 6M18.5 6.5a9 9 0 0 1 0 11"></path></svg>';

function speakerButton(text, label) {
  return `<button class="speak-button" type="button" data-speak="${escapeHTML(text)}" aria-pressed="false" aria-label="Listen to ${escapeHTML(label)} in Dutch" title="Listen in Dutch">${speakerIcon}</button>`;
}

function stopSpeech(button = activeSpeechButton) {
  if (!button) return;
  button.classList.remove('is-speaking');
  button.setAttribute('aria-pressed', 'false');
  if (activeSpeechButton === button) activeSpeechButton = null;
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('.speak-button');
  if (!button) return;
  const text = button.dataset.speak || (button.id === 'reading-speak' ? $('#reading-dutch').textContent : '');
  if (!text) return;
  if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
    $('#speech-status').hidden = false;
    $('#speech-status').textContent = 'Speech playback is not available in this browser.';
    return;
  }

  const synth = window.speechSynthesis;
  if (activeSpeechButton === button && synth.speaking) {
    synth.cancel();
    stopSpeech(button);
    return;
  }

  if (activeSpeechButton) stopSpeech(activeSpeechButton);
  synth.cancel();
  $('#speech-status').hidden = true;
  $('#speech-status').textContent = '';
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'nl-NL';
  utterance.rate = 0.88;
  const voices = synth.getVoices();
  const dutchVoice = voices.find((voice) => voice.lang.toLowerCase() === 'nl-nl')
    || voices.find((voice) => voice.lang.toLowerCase().startsWith('nl-'))
    || voices.find((voice) => voice.lang.toLowerCase() === 'nl');
  if (dutchVoice) utterance.voice = dutchVoice;
  else if (voices.length) {
    $('#speech-status').hidden = false;
    $('#speech-status').textContent = 'No Dutch voice was found on this device; the browser will use its closest available voice.';
  } else {
    $('#speech-status').hidden = true;
  }

  activeSpeechButton = button;
  button.classList.add('is-speaking');
  button.setAttribute('aria-pressed', 'true');
  utterance.onend = () => stopSpeech(button);
  utterance.onerror = () => stopSpeech(button);
  synth.speak(utterance);
});

function readStoredLessons() {
  try {
    const lessons = JSON.parse(localStorage.getItem(lessonsStorageKey) || '[]');
    return Array.isArray(lessons) ? lessons : [];
  } catch {
    return [];
  }
}

function storeLesson(lesson) {
  const lessons = readStoredLessons();
  const index = lessons.findIndex((item) => item.date === lesson.date);
  if (index === -1) lessons.push(lesson);
  else lessons[index] = { ...lessons[index], ...lesson };
  localStorage.setItem(lessonsStorageKey, JSON.stringify(lessons));
}

function showNotice(message, setup = false) {
  const notice = $('#notice');
  notice.hidden = false;
  notice.innerHTML = setup
    ? `<strong>API key setup required</strong>${escapeHTML(message)}`
    : `<strong>Couldn’t load today’s lesson</strong>${escapeHTML(message)} <button id="retry" class="text-toggle" type="button">Try again ↗</button>`;
  $('#retry')?.addEventListener('click', loadToday);
}

function renderLesson(lesson) {
  activeLesson = { ...lesson, learned: Boolean(lesson.learned) };
  $('#notice').hidden = true;
  $('#loading').hidden = true;
  $('#lesson-content').hidden = false;
  $('#lesson-topic').textContent = lesson.topic || 'A fresh start';
  $('#learned-checkbox').checked = activeLesson.learned;
  $('#learned-checkbox').disabled = false;
  $('#completion-status').textContent = '';
  $('#vocabulary').innerHTML = lesson.vocabulary.map((word) => `
    <div class="vocab-item">
      <div class="vocab-main"><span class="vocab-dutch">${escapeHTML(word.dutch)}</span>${speakerButton(word.dutch, word.dutch)}<span class="vocab-pos">${escapeHTML(word.partOfSpeech)}</span></div>
      <span class="vocab-english">${escapeHTML(word.english)}</span>
      <div class="vocab-example">${escapeHTML(word.example)} <span>· ${escapeHTML(word.exampleTranslation)}</span></div>
    </div>`).join('');
  $('#reading-title').textContent = lesson.reading.title;
  $('#reading-dutch').textContent = lesson.reading.dutch;
  $('#reading-speak').dataset.speak = lesson.reading.dutch;
  $('#reading-english').textContent = lesson.reading.english;
  $('#reading-english').hidden = true;
  $('#translation-toggle').setAttribute('aria-expanded', 'false');
  $('#toggle-label').textContent = 'Show English translation';
  $('#grammar-title').textContent = lesson.grammar.title;
  $('#grammar-explanation').textContent = lesson.grammar.explanation;
  $('#grammar-examples').innerHTML = lesson.grammar.examples.map((example) => `<div class="grammar-example"><span class="grammar-dutch">${escapeHTML(example.dutch)}${speakerButton(example.dutch, 'grammar example')}</span><span>${escapeHTML(example.english)}</span></div>`).join('');
}

async function loadToday() {
  $('#loading').hidden = false;
  $('#notice').hidden = true;
  const existing = readStoredLessons().find((lesson) => lesson.date === dateKey);
  if (existing) {
    renderLesson(existing);
    loadHistory();
    return;
  }
  try {
    const recentTopics = readStoredLessons().slice(-10).map((lesson) => lesson.topic).filter(Boolean).join('|');
    const params = new URLSearchParams({ date: dateKey, topics: recentTopics });
    const response = await fetch(`/api/today?${params}`);
    const body = await response.json();
    if (!response.ok) {
      showNotice(body.error || 'Please check your setup and try again.', response.status === 503);
      $('#loading').hidden = true;
      return;
    }
    storeLesson(body);
    renderLesson(body);
    loadHistory();
  } catch {
    $('#loading').hidden = true;
    showNotice('Check that the local app is running, then try again.');
  }
}

async function loadHistory() {
  try {
    let lessons = readStoredLessons();
    // Import existing local-server history once when the browser has no saved lessons.
    if (!lessons.length) {
      try {
        const response = await fetch('/api/history');
        if (response.ok) {
          const imported = await response.json();
          if (Array.isArray(imported) && imported.length) {
            imported.forEach(storeLesson);
            lessons = readStoredLessons();
          }
        }
      } catch {}
    }
    lessons.sort((a, b) => b.date.localeCompare(a.date));
    $('#history-count').textContent = `${lessons.length} ${lessons.length === 1 ? 'DAY' : 'DAYS'}`;
    const list = $('#history-list');
    if (!lessons.length) {
      list.innerHTML = '<div class="history-empty">Your daily lessons will be saved here as you go.</div>';
      return;
    }
    list.innerHTML = lessons.map((lesson) => {
      const label = new Date(`${lesson.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
      return `<button class="history-item${lesson.learned ? ' is-learned' : ''}" type="button" data-date="${escapeHTML(lesson.date)}"><span class="history-date">${escapeHTML(label)}</span><span class="history-topic">${escapeHTML(lesson.topic || 'Daily lesson')}</span><span class="history-words">${lesson.learned ? '✓ LEARNED' : '10 WORDS&nbsp; ↗'}</span></button>`;
    }).join('');
    list.querySelectorAll('.history-item').forEach((button) => button.addEventListener('click', async () => {
      const item = lessons.find((lesson) => lesson.date === button.dataset.date);
      if (item) {
        renderLesson(item);
        $('#lesson-date').textContent = new Date(`${item.date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase();
        window.scrollTo({ top: $('.lesson-card').offsetTop - 20, behavior: 'smooth' });
      }
    }));
  } catch {}
}

$('#learned-checkbox').addEventListener('change', async (event) => {
  if (!activeLesson?.date) return;
  const checkbox = event.currentTarget;
  const previousValue = activeLesson.learned;
  const nextValue = checkbox.checked;
  checkbox.disabled = true;
  $('#completion-status').textContent = 'Saving…';
  try {
    const updated = { ...activeLesson, learned: nextValue };
    storeLesson(updated);
    activeLesson = updated;
    $('#completion-status').textContent = 'Saved';
    loadHistory();
  } catch {
    checkbox.checked = previousValue;
    $('#completion-status').textContent = 'Could not save';
  } finally {
    checkbox.disabled = false;
  }
});

$('#translation-toggle').addEventListener('click', () => {
  const button = $('#translation-toggle');
  const expanded = button.getAttribute('aria-expanded') === 'true';
  button.setAttribute('aria-expanded', String(!expanded));
  $('#reading-english').hidden = expanded;
  $('#toggle-label').textContent = expanded ? 'Show English translation' : 'Hide English translation';
});

$('#history-toggle').addEventListener('click', () => {
  const button = $('#history-toggle');
  const expanded = button.getAttribute('aria-expanded') === 'true';
  button.setAttribute('aria-expanded', String(!expanded));
  $('#history-list').hidden = expanded;
  if (!expanded) loadHistory();
});

loadToday();
