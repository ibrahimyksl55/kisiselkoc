const LOGS_KEY = "gym_coach_logs_v2";
const EXERCISES_KEY = "gym_coach_exercises_v2";

let editingId = null;
let chartInstance = null;
let timerInterval = null;
let remainingSeconds = 90;

let cache = {
  exercises: [],
  logs: []
};

const els = {
  exerciseSelect: document.getElementById("exerciseSelect"),
  toggleAddExerciseBtn: document.getElementById("toggleAddExerciseBtn"),
  deleteExerciseBtn: document.getElementById("deleteExerciseBtn"),
  newExerciseBox: document.getElementById("newExerciseBox"),
  newExerciseInput: document.getElementById("newExerciseInput"),
  addExerciseBtn: document.getElementById("addExerciseBtn"),
  logForm: document.getElementById("logForm"),
  weightInput: document.getElementById("weightInput"),
  repsInput: document.getElementById("repsInput"),
  submitBtn: document.getElementById("submitBtn"),
  cancelEditBtn: document.getElementById("cancelEditBtn"),
  coachTip: document.getElementById("coachTip"),
  historyBody: document.getElementById("historyBody"),
  emptyState: document.getElementById("emptyState"),
  recordCountBadge: document.getElementById("recordCountBadge"),
  chartSubtitle: document.getElementById("chartSubtitle"),
  prBadge: document.getElementById("prBadge"),
  progressChart: document.getElementById("progressChart"),
  exportBtn: document.getElementById("exportBtn"),
  importInput: document.getElementById("importInput"),
  timerDisplay: document.getElementById("timerDisplay"),
  stopTimerBtn: document.getElementById("stopTimerBtn")
};

// --- Yardımcılar ---
function normalizeName(str) {
  return String(str || "").trim().toLowerCase();
}

function safeReadArray(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function safeWriteJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function getExercises() {
  const unique = [];
  cache.exercises.forEach((name) => {
    const clean = String(name || "").trim();
    if (clean && !unique.some((item) => normalizeName(item) === normalizeName(clean))) {
      unique.push(clean);
    }
  });
  return unique;
}

function saveExercises(list) {
  const unique = [];
  (Array.isArray(list) ? list : []).forEach((name) => {
    const clean = String(name || "").trim();
    if (clean && !unique.some((item) => normalizeName(item) === normalizeName(clean))) {
      unique.push(clean);
    }
  });

  cache.exercises = unique;
  safeWriteJson(EXERCISES_KEY, unique);

  if (window.GymDB) {
    window.GymDB.saveExercises(unique).catch((err) => {
      console.error("IndexedDB hareket kayıt hatası:", err);
    });
  }
}

function getLogs() {
  return Array.isArray(cache.logs) ? cache.logs : [];
}

function saveLogs(logs) {
  const list = Array.isArray(logs) ? logs : [];
  cache.logs = list;
  safeWriteJson(LOGS_KEY, list);

  if (window.GymDB) {
    window.GymDB.saveLogs(list).catch((err) => {
      console.error("IndexedDB set kayıt hatası:", err);
    });
  }
}

// --- Arayüz Güncelleme ---
function syncDeleteExerciseButton() {
  if (!els.deleteExerciseBtn) return;
  const hasExercise = Boolean(els.exerciseSelect.value);
  els.deleteExerciseBtn.disabled = !hasExercise;
  els.deleteExerciseBtn.title = hasExercise
    ? "Seçili hareketi listeden kaldır"
    : "Silinecek hareket yok";
}

function populateExerciseSelect(selectedName) {
  const exercises = getExercises();

  if (exercises.length === 0) {
    els.exerciseSelect.innerHTML = `<option value="">Önce hareket ekle</option>`;
    els.exerciseSelect.value = "";
    syncDeleteExerciseButton();
    return;
  }

  const current = selectedName || els.exerciseSelect.value || exercises[0];

  els.exerciseSelect.innerHTML = exercises
    .map((name) => `<option value="${name}">${name}</option>`)
    .join("");

  const matched = exercises.find((name) => normalizeName(name) === normalizeName(current));
  els.exerciseSelect.value = matched || exercises[0];
  syncDeleteExerciseButton();
}

function updateCoachTip(filteredLogs) {
  if (filteredLogs.length === 0) {
    els.coachTip.textContent = "Koç notu: İlk kaydını gir, başlangıç çizgin oluşsun.";
    return;
  }

  const last = filteredLogs[filteredLogs.length - 1];
  if (Number(last.reps) >= 12) {
    const nextWeight = (Number(last.weight) + 2.5).toFixed(1).replace(".0", "");
    els.coachTip.textContent = `Koç notu: ${last.weight} kg ile ${last.reps} tekrar çıktı. Bir sonraki seansta ${nextWeight} kg deneyebilirsin.`;
  } else {
    els.coachTip.textContent = `Koç notu: Hedef ${last.weight} kg ile 12 tekrara ulaşmak (son: ${last.reps} tekrar).`;
  }
}

function renderTable(filteredLogs) {
  els.recordCountBadge.textContent = `${filteredLogs.length} kayıt`;

  if (filteredLogs.length === 0) {
    els.historyBody.innerHTML = "";
    els.emptyState.classList.remove("hidden");
    return;
  }

  els.emptyState.classList.add("hidden");
  const rows = filteredLogs.slice().reverse();

  els.historyBody.innerHTML = rows
    .map(
      (item) => `
      <tr>
        <td>${item.date}</td>
        <td>${item.exercise}</td>
        <td><strong>${item.weight} kg</strong> × ${item.reps}</td>
        <td class="text-right">
          <div class="row-actions">
            <button type="button" class="btn btn-soft btn-sm" onclick="startEdit(${item.id})">Düzenle</button>
            <button type="button" class="btn btn-danger-soft btn-sm" onclick="deleteLog(${item.id})">Sil</button>
          </div>
        </td>
      </tr>
    `
    )
    .join("");
}

function renderChart(exercise, filteredLogs) {
  const titleExercise = exercise || "Hareket seçilmedi";
  els.chartSubtitle.textContent = `${titleExercise} — tarih bazlı en yüksek ağırlık (kg) değişimi`;

  if (filteredLogs.length > 0) {
    const maxWeight = Math.max(...filteredLogs.map((l) => Number(l.weight)));
    els.prBadge.textContent = `PR: ${maxWeight} kg`;
    els.prBadge.classList.remove("hidden");
  } else {
    els.prBadge.classList.add("hidden");
  }

  if (typeof Chart === "undefined") {
    return;
  }

  const labels = filteredLogs.map((item) => item.date);
  const data = filteredLogs.map((item) => Number(item.weight));

  if (chartInstance) {
    chartInstance.destroy();
  }

  chartInstance = new Chart(els.progressChart, {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: `${titleExercise} (kg)`,
          data,
          borderColor: "#2563eb",
          backgroundColor: "rgba(37, 99, 235, 0.08)",
          borderWidth: 2.5,
          pointRadius: 4,
          pointBackgroundColor: "#2563eb",
          tension: 0.25,
          fill: true
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false }
      },
      scales: {
        x: {
          grid: { display: false }
        },
        y: {
          beginAtZero: false,
          grid: { color: "#f1f5f9" }
        }
      }
    }
  });
}

function render() {
  const exercise = els.exerciseSelect.value;
  const target = normalizeName(exercise);
  const filtered = target
    ? getLogs().filter((item) => normalizeName(item.exercise) === target)
    : [];

  updateCoachTip(filtered);
  renderTable(filtered);
  renderChart(exercise, filtered);
}

// --- CRUD İşlemleri ---
function resetFormMode() {
  editingId = null;
  els.submitBtn.textContent = "Kaydet";
  els.cancelEditBtn.classList.add("hidden");
  els.repsInput.value = "";
}

window.startEdit = function (id) {
  const target = getLogs().find((item) => item.id === id);
  if (!target) return;

  editingId = id;
  populateExerciseSelect(target.exercise);
  els.weightInput.value = target.weight;
  els.repsInput.value = target.reps;
  els.submitBtn.textContent = "Güncelle";
  els.cancelEditBtn.classList.remove("hidden");
  els.weightInput.focus();
};

window.deleteLog = function (id) {
  const updated = getLogs().filter((item) => item.id !== id);
  saveLogs(updated);
  if (editingId === id) resetFormMode();
  render();
};

// --- Hareket Ekleme & Silme ---
els.toggleAddExerciseBtn.addEventListener("click", () => {
  els.newExerciseBox.classList.toggle("hidden");
  if (!els.newExerciseBox.classList.contains("hidden")) {
    els.newExerciseInput.focus();
  }
});

els.addExerciseBtn.addEventListener("click", () => {
  const name = els.newExerciseInput.value.trim();
  if (!name) return;

  const existing = getExercises();
  if (existing.some((ex) => normalizeName(ex) === normalizeName(name))) {
    alert("Bu hareket zaten listede var.");
    return;
  }

  existing.push(name);
  saveExercises(existing);

  els.newExerciseInput.value = "";
  els.newExerciseBox.classList.add("hidden");
  populateExerciseSelect(name);
  render();
});

if (els.deleteExerciseBtn) {
  els.deleteExerciseBtn.addEventListener("click", () => {
    const target = els.exerciseSelect.value;
    if (!target || els.deleteExerciseBtn.disabled) return;

    const confirmed = confirm(
      `"${target}" hareketini listeden silmek istiyor musun? Geçmiş set kayıtları korunur.`
    );
    if (!confirmed) return;

    const updated = getExercises().filter(
      (name) => normalizeName(name) !== normalizeName(target)
    );
    saveExercises(updated);

    resetFormMode();
    populateExerciseSelect(updated[0] || "");
    render();
  });
}

// --- Form Gönderme ---
els.logForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const exercise = els.exerciseSelect.value;
  if (!exercise) {
    alert("Önce bir hareket ekle.");
    return;
  }

  const weight = parseFloat(els.weightInput.value);
  const reps = parseInt(els.repsInput.value, 10);
  if (isNaN(weight) || isNaN(reps) || reps < 1) return;

  const logs = getLogs().slice();

  if (editingId !== null) {
    const idx = logs.findIndex((item) => item.id === editingId);
    if (idx !== -1) {
      logs[idx].exercise = exercise;
      logs[idx].weight = weight;
      logs[idx].reps = reps;
    }
  } else {
    logs.push({
      id: Date.now(),
      date: new Date().toISOString().slice(0, 10),
      exercise,
      weight,
      reps
    });
  }

  saveLogs(logs);
  resetFormMode();
  render();
});

els.cancelEditBtn.addEventListener("click", resetFormMode);
els.exerciseSelect.addEventListener("change", () => {
  resetFormMode();
  syncDeleteExerciseButton();
  render();
});

// --- Dinlenme Sayacı ---
function formatTime(totalSec) {
  const min = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const sec = String(totalSec % 60).padStart(2, "0");
  return `${min}:${sec}`;
}

function startTimer(seconds) {
  clearInterval(timerInterval);
  remainingSeconds = seconds;
  els.timerDisplay.textContent = formatTime(remainingSeconds);

  timerInterval = setInterval(() => {
    remainingSeconds--;
    if (remainingSeconds <= 0) {
      clearInterval(timerInterval);
      els.timerDisplay.textContent = "Hazır!";
      return;
    }
    els.timerDisplay.textContent = formatTime(remainingSeconds);
  }, 1000);
}

document.querySelectorAll("[data-sec]").forEach((btn) => {
  btn.addEventListener("click", () => startTimer(Number(btn.dataset.sec)));
});

els.stopTimerBtn.addEventListener("click", () => {
  clearInterval(timerInterval);
  els.timerDisplay.textContent = "01:30";
});

// --- Yedek İndir / Yükle ---
els.exportBtn.addEventListener("click", () => {
  const payload = {
    version: 2,
    exportedAt: new Date().toISOString(),
    exercises: getExercises(),
    logs: getLogs()
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json"
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "gym-coach-yedek.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

els.importInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    const text = String(reader.result || "").replace(/^\uFEFF/, "").trim();
    let parsed;

    try {
      parsed = JSON.parse(text);
    } catch {
      alert("Geçersiz JSON dosyası.");
      return;
    }

    if (Array.isArray(parsed)) {
      saveLogs(parsed);
    } else if (parsed && typeof parsed === "object") {
      const importedExercises = Array.isArray(parsed.exercises)
        ? parsed.exercises
        : Array.isArray(parsed.customExercises)
          ? parsed.customExercises
          : null;

      if (importedExercises) {
        saveExercises(importedExercises);
      }
      if (Array.isArray(parsed.logs)) {
        saveLogs(parsed.logs);
      }
    } else {
      alert("Yedek dosyası beklenen formatta değil.");
      return;
    }

    populateExerciseSelect();
    render();
  };

  reader.readAsText(file, "utf-8");
  e.target.value = "";
});

// --- Başlat ---
async function bootstrap() {
  cache.exercises = safeReadArray(EXERCISES_KEY);
  cache.logs = safeReadArray(LOGS_KEY);

  if (window.GymDB) {
    try {
      await window.GymDB.initAndMigrate(LOGS_KEY, EXERCISES_KEY);
      const [dbExercises, dbLogs] = await Promise.all([
        window.GymDB.getExercises(),
        window.GymDB.getLogs()
      ]);

      if (dbExercises.length > 0 || cache.exercises.length === 0) {
        cache.exercises = dbExercises;
      }
      if (dbLogs.length > 0 || cache.logs.length === 0) {
        cache.logs = dbLogs;
      }
    } catch (err) {
      console.error("IndexedDB başlatma hatası:", err);
    }
  }

  populateExerciseSelect();
  render();
}

bootstrap();