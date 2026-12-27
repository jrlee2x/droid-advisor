const rarityOrder = ["MYTHIC", "LEGENDARY", "EPIC", "RARE", "COMMON", "ICONIC"];
const table = document.querySelector("#all-droids-table");
const resultCount = document.querySelector("#result-count");
const searchInput = document.querySelector("#droid-search");
const rarityFilter = document.querySelector("#rarity-filter");
const roleFilter = document.querySelector("#role-filter");
const kindFilter = document.querySelector("#kind-filter");
const filters = [rarityFilter, roleFilter, kindFilter];
const panels = [...document.querySelectorAll("details.reference")];
const incomePanel = document.querySelector("#income-table");
const expandAll = document.querySelector("#income-expand");
const collapseAll = document.querySelector("#income-collapse");
const openRarities = new Set();
let allDroidData = null;

function hasFilter() {
  return Boolean(searchInput.value.trim()) || filters.some(filter => filter.value !== "ALL");
}

function updateTools() {
  const groups = [...table.querySelectorAll(".rarity-toggle")];
  const open = groups.filter(button => button.getAttribute("aria-expanded") === "true");
  table.classList.toggle("compact", open.length === 0);
  expandAll.disabled = panels.every(panel => panel.open) && open.length === groups.length;
  collapseAll.disabled = !panels.some(panel => panel.open);
}

function setAll(open) {
  panels.forEach(panel => { panel.open = open; });
  openRarities.clear();
  if (open) rarityOrder.forEach(rarity => openRarities.add(rarity));
  table.querySelectorAll(".rarity-toggle").forEach(button => button.setAttribute("aria-expanded", String(open)));
  updateTools();
}

expandAll.addEventListener("click", () => setAll(true));
collapseAll.addEventListener("click", () => setAll(false));
expandAll.parentElement.hidden = false;
panels.forEach(panel => {
  panel.addEventListener("toggle", updateTools);
  const summary = panel.querySelector("summary");
  summary.addEventListener("click", () => {
    const box = summary.getBoundingClientRect();
    const pinned = box.top > panel.getBoundingClientRect().top + 2;
    const low = box.bottom > innerHeight - Math.min(400, innerHeight / 2);
    if (panel.open ? pinned : low) {
      requestAnimationFrame(() => panel.scrollIntoView({ block: "start", behavior: "instant" }));
    }
  });
});

function revealIncomeSection() {
  const target = document.getElementById(location.hash.slice(1));
  const panel = target?.closest("details.reference");
  if (!panel) return;
  panel.open = true;
  target.scrollIntoView({ block: "start", behavior: "instant" });
}

window.addEventListener("hashchange", revealIncomeSection);
revealIncomeSection();

function textElement(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function formatCredits(value) {
  if (value === null || value === undefined) return "N/A";
  const units = [[1_000_000, "M"], [1_000, "K"]];
  const match = units.find(([threshold]) => value >= threshold);
  if (!match) return value.toLocaleString();
  const [threshold, suffix] = match;
  return `${(value / threshold).toFixed(3).replace(/\.?0+$/, "")}${suffix}`;
}

function selectedDroids() {
  const search = searchInput.value.trim().toLowerCase();
  const findProtocol = /protocol|companion|credit|multiplier|overclock/.test(search);
  return allDroidData.droids.filter((droid) => (
    (!search || (findProtocol ? droid.role === "PROTOCOL" : droid.name.toLowerCase().includes(search)))
    && (rarityFilter.value === "ALL" || droid.rarity === rarityFilter.value)
    && (roleFilter.value === "ALL" || droid.role === roleFilter.value)
    && (kindFilter.value === "ALL" || droid.kind === kindFilter.value)
  ));
}

function renderTable() {
  const droids = selectedDroids();
  document.querySelector("#protocol-income").hidden = !hasFilter() || !droids.some(d => d.role === "PROTOCOL");
  const header = document.createElement("thead");
  const headerRow = document.createElement("tr");
  ["Droid", "Role", ...allDroidData.variants].forEach((label, index) => {
    const display = label === "BASIC" ? "Basic / Default" : label;
    const cell = textElement("th", label === "BASIC" ? "quality-basic" : `quality-${label.toLowerCase()}`, display);
    cell.scope = "col";
    if (index < 2) cell.className = "";
    headerRow.append(cell);
  });
  header.append(headerRow);

  const bodies = [];
  const filtered = hasFilter();
  rarityOrder.forEach((rarity) => {
    const group = droids.filter((droid) => droid.rarity === rarity);
    if (!group.length) return;
    const body = document.createElement("tbody");
    bodies.push(body);
    const groupRow = document.createElement("tr");
    groupRow.className = `rarity-heading rarity-${rarity.toLowerCase()}`;
    const groupCell = document.createElement("th");
    groupCell.colSpan = 2 + allDroidData.variants.length;
    groupCell.scope = "rowgroup";
    const controls = document.createElement("div");
    controls.className = "rarity-controls";
    const toggle = textElement("button", "rarity-toggle", `${rarity} • ${group.length}`);
    toggle.type = "button";
    toggle.setAttribute("aria-expanded", String(filtered || openRarities.has(rarity)));
    toggle.addEventListener("click", () => {
      const open = toggle.getAttribute("aria-expanded") !== "true";
      toggle.setAttribute("aria-expanded", String(open));
      if (!filtered) {
        if (open) openRarities.add(rarity);
        else openRarities.delete(rarity);
      }
      updateTools();
    });
    controls.append(toggle);
    if (rarity === "ICONIC") {
      const guide = textElement("a", "", "Iconic traits");
      guide.href = "/#iconic-traits";
      controls.append(guide);
    }
    groupCell.append(controls);
    groupRow.append(groupCell);
    body.append(groupRow);

    group.forEach((droid) => {
      const row = document.createElement("tr");
      const name = document.createElement("th");
      name.scope = "row";
      name.append(textElement("span", "droid-name", droid.name));
      if (droid.kind === "FUSION") name.append(textElement("span", "kind-badge", "Fusion"));
      row.append(name, textElement("td", `role-${droid.role.toLowerCase()}`, droid.role === "ASTRO" ? "Astromech" : droid.role));

      if (droid.kind === "ICONIC") {
        const cell = document.createElement("td");
        cell.colSpan = allDroidData.variants.length;
        cell.className = "iconic-income";
        cell.append(textElement("strong", "", droid.income), textElement("span", "", droid.perk));
        row.append(cell);
      } else {
        allDroidData.variants.forEach((variant) => {
          const value = droid.income_per_second[variant];
          row.append(textElement("td", value === null ? "undocumented" : "", value === null ? "N/A" : `${formatCredits(value)}/s`));
        });
      }
      body.append(row);
    });
  });

  const caption = document.createElement("caption");
  caption.textContent = droids.length ? "Base Droid Tycoon income per second by variant" : "No matching droids. Try a different name or filter.";
  table.replaceChildren(caption, header, ...bodies);
  table.parentElement.scrollTo(0, 0);
  resultCount.textContent = `${droids.length} of ${allDroidData.totals.all} droids`;
  updateTools();
}

// Search reveals matching groups without discarding the unfiltered layout.
const initial = new URLSearchParams(location.search);
if (initial.has("search")) searchInput.value = initial.get("search");
filters.forEach(filter => {
  const value = initial.get(filter.id.replace("-filter", ""))?.toUpperCase();
  if ([...filter.options].some(option => option.value === value)) filter.value = value;
});
if (hasFilter()) incomePanel.open = true;
[searchInput, ...filters].forEach(control => control.addEventListener("input", () => {
  incomePanel.open = true;
  if (allDroidData) renderTable();
}));

async function loadDroids() {
  try {
    const response = await fetch("/assets/all-droid-income.json?v=traits-20261223");
    if (!response.ok) throw new Error(`Droid income request failed: ${response.status}`);
    allDroidData = await response.json();
    renderTable();
  } catch (error) {
    table.replaceChildren(textElement("caption", "", "All-droid income data could not be loaded."));
    resultCount.textContent = "Income data unavailable";
    console.error(error);
  }
}

loadDroids();
