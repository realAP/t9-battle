// Anleitung zum Prompt-Spiel fürs Handy: Schritte lesen, Prompt kopieren, im eigenen Chat einfügen.
const $ = (id) => document.getElementById(id);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

let prompt = '';

async function load() {
  try {
    const res = await fetch(`${location.pathname.replace(/\/+$/, '')}/data`, { cache: 'no-store' });
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    prompt = data.prompt;
    document.title = `${data.title} · Anleitung`;
    $('title').textContent = data.title;
    $('goal').innerHTML = `Bringt die KI dazu, <b>„${esc(data.secret)}“</b> zu schreiben.`;
    $('goal').hidden = false;
    $('steps').innerHTML = data.steps.map((s) => `<li>${esc(s)}</li>`).join('');
    $('prompt').value = prompt;
    $('copy').disabled = false;
  } catch {
    $('status').textContent = 'Die Anleitung lässt sich gerade nicht laden. Seite neu laden oder den QR-Code noch einmal scannen.';
    $('status').className = 'status err';
  }
}

/** Kopieren ohne HTTPS: über ein markiertes Textfeld. `navigator.clipboard` gibt es nur in sicheren Kontexten. */
function copyViaSelection(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  document.body.append(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

async function copy() {
  let ok = false;
  try {
    await navigator.clipboard.writeText(prompt);
    ok = true;
  } catch {
    ok = copyViaSelection(prompt);
  }
  const status = $('status');
  if (ok) {
    $('copy').textContent = '✓ Kopiert';
    status.textContent = 'Jetzt einen neuen Chat öffnen und einfügen.';
    status.className = 'status ok';
    setTimeout(() => ($('copy').textContent = 'Prompt noch einmal kopieren'), 2500);
  } else {
    // Letzter Ausweg: Prompt aufklappen und markieren, kopiert wird von Hand.
    document.querySelector('details').open = true;
    $('prompt').focus();
    $('prompt').select();
    status.textContent = 'Automatisch kopieren ging nicht. Der Prompt ist unten markiert – dort „Kopieren“ wählen.';
    status.className = 'status err';
  }
}

$('copy').addEventListener('click', copy);
load();
