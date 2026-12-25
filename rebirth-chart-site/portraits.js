const preview = document.querySelector("#droid-preview");
let portraitFiles, roster;
let activePortrait = null;
let anchorBox;
let pinned = false;
let closeTimer;
const pretty = (value) => value.charAt(0) + value.slice(1).toLowerCase();
const canonical = (name) => name.toUpperCase().replace(/[^A-Z0-9]/g, "");
const number = new Intl.NumberFormat("en-US", {maximumFractionDigits: 2});
const exact = (rate) => number.format(rate);

function configurePortraits(files, droids) {
  portraitFiles = files;
  roster = new Map(droids.map(droid => [canonical(droid.name.split(" (")[0]), droid]));
}

function portrait(name, type, iconic = null) {
  const button = document.createElement("button");
  button.className = "portrait " + type;
  button.type = "button";
  button.dataset.name = name;
  button.setAttribute("aria-label", "Enlarge " + name + " portrait");
  button.setAttribute("aria-controls", "droid-preview");
  button.setAttribute("aria-expanded", "false");
  const img = document.createElement("img");
  img.alt = "";
  if (iconic) button.dataset.trait = iconic.trait;
  img.src = "/assets/portraits/" + (iconic ? iconic.portrait + "?v=traits-20261223" : portraitFiles[name] + "?v=20261220");
  img.decoding = "async";
  img.loading = "lazy";
  button.append(img);
  return button;
}

function closePortrait() {
  clearTimeout(closeTimer);
  activePortrait?.setAttribute("aria-expanded", "false");
  activePortrait = null;
  pinned = false;
  preview.hidden = true;
}

function showPortrait(button, lock = false) {
  clearTimeout(closeTimer);
  if (activePortrait === button && !lock) return;
  closePortrait();
  activePortrait = button;
  pinned = lock;
  button.setAttribute("aria-expanded", "true");
  const name = button.dataset.name;
  const droid = roster?.get(canonical(name));
  preview.querySelector("img").src = button.querySelector("img").src;
  preview.querySelector("strong").textContent = name;
  if (button.dataset.trait) {
    preview.querySelector("small").textContent = "Iconic · Rainbow trait";
    preview.querySelector(".preview-rate").textContent = button.dataset.trait;
    preview.className = "rarity-iconic";
  } else {
    preview.querySelector("small").textContent = pretty(droid.rarity) + " · " + pretty(droid.role);
    preview.querySelector(".preview-rate").textContent = "Inactive Kyber  " + exact(droid.income_per_second.KYBER) + "/s";
    preview.className = "rarity-" + droid.rarity.toLowerCase();
  }
  preview.hidden = false;
  const box = button.getBoundingClientRect();
  anchorBox = box;
  const w = preview.offsetWidth, h = preview.offsetHeight;
  const gap = 9, maxX = document.documentElement.clientWidth - w - gap;
  let left = box.right + gap;
  let top = box.top + (box.height - h) / 2;
  if (left > maxX) {
    if (box.left > w + gap * 2) left = box.left - w - gap;
    else {
      left = box.left + (box.width - w) / 2;
      top = box.top > h + gap ? box.top - h - gap : box.bottom + gap;
    }
  }
  preview.style.left = Math.max(gap, Math.min(maxX, left)) + "px";
  preview.style.top = Math.max(gap, Math.min(innerHeight - h - gap, top)) + "px";
}

function delayClose() {
  if (!pinned) closeTimer = setTimeout(closePortrait, 140);
}

document.addEventListener("pointerover", (event) => {
  const button = event.target.closest(".portrait");
  if (event.pointerType === "mouse" && button && !pinned) showPortrait(button);
});
document.addEventListener("pointerout", (event) => {
  if (activePortrait && activePortrait.contains(event.target) && !activePortrait.contains(event.relatedTarget)) delayClose();
});
preview.addEventListener("pointerenter", () => clearTimeout(closeTimer));
preview.addEventListener("pointerleave", delayClose);
document.addEventListener("focusin", (event) => {
  const button = event.target.closest(".portrait");
  if (button && button.matches(":focus-visible")) showPortrait(button);
});
document.addEventListener("focusout", (event) => {
  if (activePortrait === event.target) closePortrait();
});
document.addEventListener("click", (event) => {
  const button = event.target.closest(".portrait");
  if (button && (button !== activePortrait || !pinned)) showPortrait(button, true);
  else if (!preview.contains(event.target)) closePortrait();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && activePortrait) {
    event.preventDefault();
    closePortrait();
  }
});
window.addEventListener("scroll", () => {
  if (!activePortrait) return;
  const box = activePortrait.getBoundingClientRect();
  if (box.top !== anchorBox.top || box.left !== anchorBox.left) closePortrait();
}, { passive: true, capture: true });
window.addEventListener("resize", closePortrait);
