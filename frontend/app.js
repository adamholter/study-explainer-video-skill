const slides = document.getElementById('slides');
const seedanceUnit = document.getElementById('seedanceUnit');
const tts = document.getElementById('tts');
const stt = document.getElementById('stt');
const seedance = document.getElementById('seedance');
const total = document.getElementById('total');
const breakdown = document.getElementById('breakdown');

function money(n) {
  return `$${n.toFixed(2)}`;
}

function updateCost() {
  const slideCount = Math.max(1, Number(slides.value || 1));
  const unit = Math.max(0, Number(seedanceUnit.value || 0));
  const ttsCost = Math.max(0, Number(tts.value || 0));
  const sttCost = Math.max(0, Number(stt.value || 0));
  const jobs = seedance.checked ? 1 + Math.max(0, slideCount - 1) : 0;
  const seedanceCost = jobs * unit;
  const sum = seedanceCost + ttsCost + sttCost;

  total.value = money(sum);
  breakdown.textContent = seedance.checked
    ? `${jobs} Seedance jobs at ${money(unit)} each = ${money(seedanceCost)}. TTS/STT add ${money(ttsCost + sttCost)}.`
    : `Low-cost mode: 0 AI video jobs. TTS/STT add ${money(ttsCost + sttCost)}.`;
}

[slides, seedanceUnit, tts, stt, seedance].forEach((el) => {
  el.addEventListener('input', updateCost);
  el.addEventListener('change', updateCost);
});

updateCost();
