// --- DOM references ---
const blob = document.getElementById('blob');
const blobMessage = document.getElementById('blobMessage');
const notifStatus = document.getElementById('notifStatus');
const notifButton = document.getElementById('notifButton');

const actionButtons = document.querySelectorAll('.actions__grid button');

const timerSection = document.getElementById('timerSection');
const timerPrompt = document.getElementById('timerPrompt');
const timerDisplay = document.getElementById('timerDisplay');
const timerStartBtn = document.getElementById('timerStart');
const timerCancelBtn = document.getElementById('timerCancel');

let timerSeconds = 0;
let timerInterval = null;
let timerRunning = false;
let pendingAmbientTimeout = null;
let currentPrompt = null;

const STORAGE_KEYS = {
  LAST_INTERACTION: 'bb_lastInteraction',
  LAST_NUDGE_TYPE: 'bb_lastNudgeType'
};

// --- Prompt definitions ---
// All time-boxed; everything stops when timer ends.

const prompts = {
  move: [
    {
      label: '2-minute stretch',
      duration: 2 * 60,
      text: "Stand up. Reach overhead, roll your shoulders, gently twist side to side. You only move until the timer ends."
    },
    {
      label: '60-second shakeout',
      duration: 60,
      text: "Stand, shake out your hands, arms, and legs. Bounce on your toes a little. When the timer ends, you drop right back into whatever you were doing."
    },
    {
      label: 'Posture reset',
      duration: 75,
      text: "Unclench your jaw, drop your shoulders, sit up a bit taller, take 3 slow breaths. We’re just hitting the reset button."
    }
  ],
  clean: [
    {
      label: '15-min laundry sprint',
      duration: 15 * 60,
      text: "Is there laundry to fold or put away? For 15 minutes, do as much as you can. When the timer ends, you stop. Even if it’s not all done."
    },
    {
      label: '5-min surface sweep',
      duration: 5 * 60,
      text: "Pick one surface: nightstand, counter, desk corner. For 5 minutes, just clear trash and obvious items. No deep cleaning. You stop at the beep."
    },
    {
      label: '10-min dish dash',
      duration: 10 * 60,
      text: "Dishes? For 10 minutes, load, rinse, or stack. No perfection allowed. Timer ends → you’re done."
    },
    {
      label: '7-min floor swish',
      duration: 7 * 60,
      text: "Grab the Swiffer or broom. Hit the most annoying patch of floor for 7 minutes. After that, no guilt: you stop."
    }
  ],
  care: [
    {
      label: 'Water + pulse check',
      duration: 60,
      text: "Grab water and take 6 decent sips. While you do, notice your heartbeat and breathing. That’s it. No extra productivity attached."
    },
    {
      label: 'Snack scan',
      duration: 3 * 60,
      text: "Check: are you actually hungry? Use 3 minutes to grab something simple—crackers, fruit, anything easy. Eat while the timer runs."
    },
    {
      label: 'Bathroom + stretch',
      duration: 3 * 60,
      text: "Bathroom break, then a quick stretch on the way back. If you don’t need the bathroom, still stand and move while the timer runs."
    }
  ],
  brain: [
    {
      label: '3-min brain dump',
      duration: 3 * 60,
      text: "Open notes. Write every thought, task, and worry that’s pinging you. No organizing, just dump until the timer ends."
    },
    {
      label: '2-min list & choose one',
      duration: 2 * 60,
      text: "List 3–5 things tugging at your brain. When the timer ends, gently pick ONE to focus on next. The rest can wait."
    },
    {
      label: 'Nervous system check-in',
      duration: 2 * 60,
      text: "Notice: jaw, shoulders, chest, stomach. Any tight spots? Breathe into them. You don’t have to change anything—just notice until the timer ends."
    }
  ]
};

function getAllPrompts() {
  return [
    ...prompts.move,
    ...prompts.clean,
    ...prompts.care,
    ...prompts.brain
  ];
}

// --- Blob state helpers ---

function setBlobMood(mood, message) {
  blob.className = `blob blob--${mood}`;
  if (message) {
    blobMessage.textContent = message;
  }
}

function updateBlobMoodFromTime() {
  const last = Number(localStorage.getItem(STORAGE_KEYS.LAST_INTERACTION) || 0);
  if (!last) {
    setBlobMood('idle', "Hi. Pick a tiny task—I'll keep time and tell you when to stop.");
    return;
  }

  const hours = (Date.now() - last) / (1000 * 60 * 60);

  if (hours < 1) {
    setBlobMood('proud', "You’ve checked in recently. Proud of you. Want another tiny sprint?");
  } else if (hours < 3) {
    setBlobMood('idle', "It’s been a bit. Up for one small, finishable task?");
  } else if (hours < 6) {
    setBlobMood('concerned', "Hey. You kind of disappeared. Are you okay? Maybe one tiny reset?");
  } else {
    setBlobMood('annoyed', "Absolutely vanished. I am gently judging you. Come do one 2-minute thing.");
  }
}

function markInteraction(type) {
  localStorage.setItem(STORAGE_KEYS.LAST_INTERACTION, Date.now().toString());
  if (type) {
    localStorage.setItem(STORAGE_KEYS.LAST_NUDGE_TYPE, type);
  }
}

// --- Timer logic ---

function formatTime(seconds) {
  const m = String(Math.floor(seconds / 60)).padStart(2, '0');
  const s = String(seconds % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function showTimer(promptObj) {
  currentPrompt = promptObj;
  timerSeconds = promptObj.duration;
  timerDisplay.textContent = formatTime(timerSeconds);
  timerPrompt.textContent = promptObj.text;
  timerSection.hidden = false;
  timerStartBtn.disabled = false;
}

function hideTimer() {
  timerSection.hidden = true;
  currentPrompt = null;
}

function startTimer() {
  if (!currentPrompt || timerRunning) return;
  timerRunning = true;
  timerStartBtn.disabled = true;

  if (timerInterval) clearInterval(timerInterval);

  timerInterval = setInterval(() => {
    timerSeconds--;
    timerDisplay.textContent = formatTime(timerSeconds);

    if (timerSeconds <= 0) {
      clearInterval(timerInterval);
      timerInterval = null;
      timerRunning = false;
      timerDisplay.textContent = '00:00';
      onTimerDone();
    }
  }, 1000);
}

function cancelTimer() {
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = null;
  timerRunning = false;
  hideTimer();
  setBlobMood('idle', "Okay, no pressure. We can try again later.");
}

// --- Notifications ---

let notificationsEnabled = false;

function updateNotifUI() {
  notifStatus.textContent = `Notifications: ${notificationsEnabled ? 'on' : 'off'}`;
  notifButton.textContent = notificationsEnabled ? 'Notifications on' : 'Enable notifications';
  notifButton.disabled = notificationsEnabled;
}

async function requestNotifications() {
  if (!('Notification' in window)) {
    notifStatus.textContent = 'Notifications: not supported';
    return;
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }

  notificationsEnabled = permission === 'granted';
  updateNotifUI();
}

async function showNotification(title, body) {
  if (!notificationsEnabled) return;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, {
          body,
          icon: 'icons/icon-192.png',
          badge: 'icons/icon-192.png'
        });
        return;
      }
    }

    // Fallback
    new Notification(title, { body });
  } catch (e) {
    // Ignore failures silently
  }
}

// Ambient nudges while app is open
function scheduleAmbientNudge() {
  if (pendingAmbientTimeout) {
    clearTimeout(pendingAmbientTimeout);
  }

  // 45 to 90 minutes in ms
  const minMinutes = 45;
  const maxMinutes = 90;
  const delayMinutes = minMinutes + Math.random() * (maxMinutes - minMinutes);
  const delayMs = delayMinutes * 60 * 1000;

  pendingAmbientTimeout = setTimeout(() => {
    sendAmbientNudge();
    scheduleAmbientNudge(); // chain next
  }, delayMs);
}

function pickAmbientPrompt() {
  // Favor cleaning + body, because... you.
  const candidates = [
    ...prompts.clean,
    ...prompts.move,
    ...prompts.care,
    ...prompts.brain
  ];
  const index = Math.floor(Math.random() * candidates.length);
  return candidates[index];
}

function sendAmbientNudge() {
  const prompt = pickAmbientPrompt();
  const shortTitle = "Blob check-in";
  const shortBody = prompt.label;

  showNotification(shortTitle, shortBody);
}

// Called when a sprint finishes
function onTimerDone() {
  hideTimer();
  setBlobMood('proud', "Time's up. You did enough. No extra credit required.");
  markInteraction('timer_done');

  const label = currentPrompt ? currentPrompt.label : 'Sprint';
  showNotification('Done.', `${label} complete. You are officially allowed to stop now.`);
}

// --- Actions / button handlers ---

function pickRandomPrompt(category) {
  if (category === 'random') {
    const all = getAllPrompts();
    const index = Math.floor(Math.random() * all.length);
    return all[index];
  }

  const set = prompts[category];
  if (!set || !set.length) return null;
  const index = Math.floor(Math.random() * set.length);
  return set[index];
}

actionButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    const category = btn.dataset.category;
    const prompt = pickRandomPrompt(category);
    if (!prompt) return;

    markInteraction(category);
    setBlobMood('happy', "Okay. I'll keep time. You just show up.");
    showTimer(prompt);
  });
});

timerStartBtn.addEventListener('click', () => {
  startTimer();
});

timerCancelBtn.addEventListener('click', () => {
  cancelTimer();
});

notifButton.addEventListener('click', () => {
  requestNotifications();
});

// --- Service worker registration ---

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}

// --- Init on load ---

(function init() {
  // Notifications status
  notificationsEnabled = Notification && Notification.permission === 'granted';
  updateNotifUI();

  // Set initial mood
  updateBlobMoodFromTime();
  setInterval(updateBlobMoodFromTime, 5 * 60 * 1000); // refresh every 5 min

  // Schedule ambient nudges (while app remains open)
  scheduleAmbientNudge();
})();
