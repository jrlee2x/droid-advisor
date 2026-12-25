const rarityOrder = ["MYTHIC", "LEGENDARY", "EPIC", "RARE", "COMMON"];
const groups = document.querySelector("#fusion-groups");
const shoppingGrid = document.querySelector("#shopping-grid");
const copyButton = document.querySelector("#copy-shopping");
const fusionIncomeTable = document.querySelector("#fusion-income-table");
const fusionImpactTable = document.querySelector("#fusion-impact-table");
const fusionImpactSummary = document.querySelector("#fusion-impact-summary");
const fusionImpactImage = document.querySelector("#fusion-impact-image");
const openImpactViewer = document.querySelector("#open-impact-viewer");
const chartLightbox = document.querySelector("#chart-lightbox");
const chartLightboxImage = document.querySelector("#chart-lightbox-image");
const chartLightboxViewport = document.querySelector("#chart-lightbox-viewport");
const chartLightboxClose = document.querySelector("#chart-lightbox-close");
const chartZoomOut = document.querySelector("#chart-zoom-out");
const chartZoomReset = document.querySelector("#chart-zoom-reset");
const chartZoomIn = document.querySelector("#chart-zoom-in");
const chartZoomLabel = document.querySelector("#chart-zoom-label");
const chipCostTable = document.querySelector("#chip-cost-table");
let fusionData = null;
let chartZoom = 1;

const expandAll = document.querySelector("#fusion-expand");
const collapseAll = document.querySelector("#fusion-collapse");
const sectionSelector = "details.fusion-group, #fusion-references > details";
const sectionsOnPage = () => [...document.querySelectorAll(sectionSelector)];

function updateSectionTools() {
  const sections = sectionsOnPage();
  expandAll.disabled = sections.every(section => section.open);
  collapseAll.disabled = sections.every(section => !section.open);
}

function setSectionsOpen(open) {
  closePortrait();
  for (const section of sectionsOnPage()) section.open = open;
  updateSectionTools();
}

function revealTarget(hash) {
  const target = document.getElementById(hash.slice(1));
  if (!target) return;
  const section = target.closest(sectionSelector);
  if (section) section.open = true;
  return section || target;
}

function alignHashTarget() {
  const target = revealTarget(location.hash);
  if (target) requestAnimationFrame(() => target.scrollIntoView({block: "start", behavior: "instant"}));
}

expandAll.addEventListener("click", () => setSectionsOpen(true));
collapseAll.addEventListener("click", () => setSectionsOpen(false));
document.addEventListener("toggle", event => {
  if (!event.target.matches(sectionSelector)) return;
  if (!event.target.open) closePortrait();
  updateSectionTools();
}, true);
document.addEventListener("click", event => {
  const link = event.target.closest('a[href^="#"]');
  if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
    // A second click on the same fragment does not fire hashchange.
    revealTarget(link.hash);
  }
  const header = event.target.closest(".fusion-group > summary, .reference > summary");
  if (!header) return;
  const section = header.parentElement;
  const box = header.getBoundingClientRect();
  const pinned = box.top > section.getBoundingClientRect().top + 2;
  const low = box.bottom > innerHeight - Math.min(400, innerHeight / 2);
  if (section.open ? pinned : low) {
    requestAnimationFrame(() => section.scrollIntoView({block: "start", behavior: "instant"}));
  }
});

function setChartZoom(nextZoom) {
  chartZoom = Math.min(3, Math.max(0.5, nextZoom));
  chartLightboxImage.style.width = `${chartZoom * 100}%`;
  chartZoomLabel.textContent = `${Math.round(chartZoom * 100)}%`;
  chartZoomOut.disabled = chartZoom <= 0.5;
  chartZoomIn.disabled = chartZoom >= 3;
}

function openChartLightbox() {
  if (chartLightbox.open) return;
  chartLightboxImage.src = fusionImpactImage.dataset.fullSrc;
  setChartZoom(1);
  chartLightbox.showModal();
  chartLightboxViewport.scrollTo({ top: 0, left: 0 });
  chartLightboxClose.focus();
}

function closeChartLightbox() {
  if (!chartLightbox.open) return;
  chartLightbox.close();
}

function handleChartKeydown(event) {
  if (!chartLightbox.open) return;
  if (event.key === "+" || event.key === "=") {
    event.preventDefault();
    setChartZoom(chartZoom + 0.25);
  } else if (event.key === "-") {
    event.preventDefault();
    setChartZoom(chartZoom - 0.25);
  } else if (event.key === "0") {
    event.preventDefault();
    setChartZoom(1);
  }
}

openImpactViewer.addEventListener("click", openChartLightbox);
fusionImpactImage.addEventListener("click", openChartLightbox);
fusionImpactImage.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    openChartLightbox();
  }
});
chartLightboxClose.addEventListener("click", closeChartLightbox);
chartZoomOut.addEventListener("click", () => setChartZoom(chartZoom - 0.25));
chartZoomReset.addEventListener("click", () => setChartZoom(1));
chartZoomIn.addEventListener("click", () => setChartZoom(chartZoom + 0.25));
chartLightbox.addEventListener("click", (event) => {
  if (event.target === chartLightbox) closeChartLightbox();
});
chartLightbox.addEventListener("close", () => openImpactViewer.focus());
chartLightboxViewport.addEventListener("wheel", (event) => {
  if (!event.ctrlKey) return;
  event.preventDefault();
  setChartZoom(chartZoom + (event.deltaY < 0 ? 0.25 : -0.25));
}, { passive: false });
document.addEventListener("keydown", handleChartKeydown);

function textElement(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

const search = document.querySelector("#recipe-search");
const filterBar = document.querySelector("#rarity-filter");
const resultCount = document.querySelector("#result-count");
let kyber, colors, impactData;
let selectedRarity = "ALL";
let period = "second";
const income = (base, color, hours = false) =>
  Math.round(base * kyber.multipliers[color] * 100) / 100 * (hours ? 3600 : 1);

function colorHeading(color) {
  const label = textElement("span", "color-label", color);
  const gem = document.querySelector("#crystal").content.cloneNode(true);
  label.prepend(gem);
  if (kyber.projected[color]) label.append(textElement("span", "projection-mark", "*"));
  return label;
}

function recipeHeader() {
  const head = document.createElement("thead");
  const row = document.createElement("tr");
  for (const label of ["Fusion droid", "Ingredients"]) {
    const th = textElement("th", "label-heading", label);
    th.scope = "col";
    row.append(th);
  }
  for (const color of colors) {
    const th = document.createElement("th");
    th.scope = "col";
    th.className = "rate kyber-" + color.toLowerCase();
    th.append(colorHeading(color), textElement("span", "multiplier", kyber.multipliers[color] + "×"));
    row.append(th);
  }
  head.append(row);
  return head;
}

function recipeRow(recipe) {
  const row = document.createElement("tr");
  row.className = "fusion-recipe-card role-" + recipe.role.toLowerCase();
  const output = document.createElement("th");
  output.className = "output-cell";
  output.scope = "row";
  const identity = document.createElement("div");
  identity.className = "identity";
  const details = document.createElement("div");
  details.append(textElement("span", "fusion-output", recipe.output),
    textElement("span", "fusion-role", pretty(recipe.role)));
  const rates = recipe.income_per_second;
  const summary = textElement("span", "base-rates", "");
  for (const finish of ["DEFAULT", "SCOURGE"]) {
    const amount = formatCredits(recipe["income_per_" + period][finish]);
    const line = textElement("span", "", pretty(finish) + " ");
    line.append(textElement("b", "", amount));
    summary.append(line);
  }
  details.append(summary);
  identity.append(portrait(recipe.output, "output-portrait"), details);
  output.append(identity);
  const ingredients = document.createElement("td");
  ingredients.className = "ingredients-cell";
  const equation = document.createElement("div");
  equation.className = "fusion-equation";
  recipe.ingredients.forEach((name, index) => {
    if (index) equation.append(textElement("span", "operator", "+"));
    const part = document.createElement("div");
    part.className = "ingredient";
    part.append(portrait(name, "ingredient-portrait"), textElement("span", "ingredient-name", name));
    equation.append(part);
  });
  ingredients.append(equation);
  row.append(output, ingredients);
  for (const color of colors) {
    const td = document.createElement("td");
    td.className = "rate kyber-" + color.toLowerCase();
    const rate = income(rates.KYBER, color, period === "hour");
    td.append(colorHeading(color), textElement("strong", "", exact(rate)));
    row.append(td);
  }
  return row;
}

// Filtering reveals matches temporarily. Clearing it restores the original groups.
let unfilteredOpen = new Set();
let filtered = false;
function renderRecipes({keepOpen = false} = {}) {
  closePortrait();
  const previous = new Set([...groups.querySelectorAll("details[open]")].map(group => group.id));
  if (!filtered) unfilteredOpen = previous;
  const query = canonical(search.value);
  filtered = Boolean(query) || selectedRarity !== "ALL";
  const matching = fusionData.recipes.filter((recipe) =>
    [recipe.output, ...recipe.ingredients].some(name => canonical(name).includes(query)));
  const visible = matching.filter(recipe => selectedRarity === "ALL" || recipe.rarity === selectedRarity);
  const sections = [];
  for (const rarity of rarityOrder) {
    const recipes = visible.filter(recipe => recipe.rarity === rarity);
    if (!recipes.length) continue;
    const section = document.createElement("details");
    section.className = "fusion-group rarity-" + rarity.toLowerCase();
    section.id = "group-" + rarity.toLowerCase();
    section.open = keepOpen ? previous.has(section.id) : filtered || unfilteredOpen.has(section.id);
    const header = document.createElement("summary");
    const title = textElement("h2", "fusion-group-title", pretty(rarity));
    const samples = document.createElement("span");
    samples.className = "recipe-samples";
    samples.setAttribute("aria-hidden", "true");
    for (const recipe of recipes) {
      const img = new Image(32, 32);
      img.alt = "";
      img.src = "/assets/portraits/" + kyber.portraits[recipe.output] + "?v=20261220";
      samples.append(img);
    }
    const count = recipes.length + (recipes.length === 1 ? " recipe" : " recipes");
    header.append(title, samples, textElement("span", "recipe-count", count));
    const table = document.createElement("table");
    table.className = period === "hour" ? "recipe-table hourly" : "recipe-table";
    table.setAttribute("aria-label", pretty(rarity) + " recipes and Kyber credits per " + period + ". Red is projected.");
    const body = document.createElement("tbody");
    body.append(...recipes.map(recipeRow));
    table.append(recipeHeader(), body);
    section.append(header, table);
    sections.push(section);
  }
  groups.replaceChildren(...sections);
  updateSectionTools();
  resultCount.textContent = visible.length + " of " + fusionData.recipes.length + " recipes";
  document.querySelector("#empty-results").hidden = visible.length > 0;
  for (const button of filterBar.children) {
    button.setAttribute("aria-pressed", String(button.dataset.rarity === selectedRarity));
  }
  for (const button of document.querySelectorAll("[data-period]")) {
    button.setAttribute("aria-pressed", String(button.dataset.period === period));
  }
}

function setupRecipes() {
  for (const rarity of ["ALL", ...rarityOrder]) {
    const button = textElement("button", "rarity-" + rarity.toLowerCase(), pretty(rarity));
    button.type = "button";
    button.dataset.rarity = rarity;
    button.addEventListener("click", () => {
      selectedRarity = rarity;
      renderRecipes();
    });
    filterBar.append(button);
  }
  search.addEventListener("input", () => renderRecipes());
  document.querySelector("#clear-search").addEventListener("click", () => {
    selectedRarity = "ALL";
    search.value = "";
    renderRecipes();
    search.focus();
  });
  for (const button of document.querySelectorAll("[data-period]")) {
    button.addEventListener("click", () => {
      period = button.dataset.period;
      renderRecipes({keepOpen: true});
    });
  }
  document.querySelector("#impact-colors").addEventListener("change", () => renderFusionImpact(impactData));
  renderRecipes();
}


function formatCredits(value) {
  const units = [
    [1_000_000_000_000, "T"],
    [1_000_000_000, "B"],
    [1_000_000, "M"],
    [1_000, "K"],
  ];
  const match = units.find(([threshold]) => value >= threshold);
  if (!match) return value.toLocaleString();
  const [threshold, suffix] = match;
  return `${(value / threshold).toFixed(3).replace(/\.?0+$/, "")}${suffix}`;
}

function renderFusionIncome() {
  const variants = Object.keys(fusionData.recipes[0].income_per_hour);
  const header = document.createElement("thead");
  const headerRow = document.createElement("tr");
  const droidHeader = textElement("th", "", "Droid");
  droidHeader.scope = "col";
  headerRow.append(droidHeader);
  variants.forEach((variant) => {
    const label = variant === "KYBER" ? "Inactive Kyber" : pretty(variant);
    const cell = textElement("th", `quality-${variant.toLowerCase()}`, label);
    cell.scope = "col";
    headerRow.append(cell);
  });
  header.append(headerRow);

  const body = document.createElement("tbody");
  rarityOrder.forEach((rarity) => {
    fusionData.recipes.filter((recipe) => recipe.rarity === rarity).forEach((recipe) => {
      const row = document.createElement("tr");
      const label = document.createElement("th");
      label.scope = "row";
      label.className = `rarity-${rarity.toLowerCase()}`;
      label.append(
        textElement("span", "income-droid-name", recipe.output),
        textElement("span", "income-droid-role", recipe.role),
      );
      row.append(label);
      variants.forEach((variant) => {
        const cell = document.createElement("td");
        cell.append(
          textElement("strong", "income-secondly", `${formatCredits(recipe.income_per_second[variant])}/s`),
          textElement("span", "income-hourly", `${formatCredits(recipe.income_per_hour[variant])}/h`),
        );
        row.append(cell);
      });
      body.append(row);
    });
  });

  const caption = document.createElement("caption");
  caption.textContent = "Base fusion droid earnings per second by variant";
  fusionIncomeTable.replaceChildren(caption, header, body);
}

function formatSignedCredits(value) {
  if (value === 0) return "0";
  return `${value > 0 ? "+" : "-"}${formatCredits(Math.abs(value))}`;
}

function renderFusionImpact(data) {
  const byColor = document.querySelector("#impact-colors").value === "colors";
  const columns = byColor ? colors : data.variants;
  fusionImpactTable.classList.toggle("colors", byColor);
  document.querySelector(".fusion-impact-chart-frame").hidden = byColor;
  const header = document.createElement("thead");
  const headerRow = document.createElement("tr");
  const droidHeader = textElement("th", "", "Fusion droid");
  droidHeader.scope = "col";
  headerRow.append(droidHeader);
  columns.forEach((variant) => {
    const label = byColor ? variant + (kyber.projected[variant] ? " (preview)" : "")
      : variant === "BASIC" ? "Basic / Default" : variant === "KYBER" ? "Inactive Kyber" : pretty(variant);
    const cell = textElement("th", (byColor ? "kyber-" : "quality-") + variant.toLowerCase(), label);
    cell.scope = "col";
    headerRow.append(cell);
  });
  header.append(headerRow);

  const body = document.createElement("tbody");
  rarityOrder.forEach((rarity) => {
    data.comparisons.filter((comparison) => comparison.rarity === rarity).forEach((comparison) => {
      const row = document.createElement("tr");
      const label = document.createElement("th");
      label.scope = "row";
      label.className = `rarity-${rarity.toLowerCase()}`;
      label.append(
        textElement("span", "income-droid-name", comparison.output),
        textElement("span", "impact-ingredients", comparison.ingredients.join(" + ")),
      );
      row.append(label);

      columns.forEach((variant) => {
        const result = comparison.variants[byColor ? "KYBER" : variant];
        const rate = amount => byColor ? income(amount, variant) : amount;
        const cell = document.createElement("td");
        if (!result) {
          cell.className = "impact-undocumented";
          cell.textContent = "N/A";
        } else {
          cell.className = `impact-${result.outcome}`;
          cell.append(
            textElement("strong", "impact-net", `${formatSignedCredits(rate(result.net_income_per_second))}/s`),
            textElement("span", "impact-flow", `${formatCredits(rate(result.input_income_per_second))}/s → ${formatCredits(rate(result.output_income_per_second))}/s`),
            textElement("span", "impact-retained", `${(result.retained_ratio * 100).toFixed(1)}% retained`),
          );
        }
        row.append(cell);
      });
      body.append(row);
    });
  });

  const caption = document.createElement("caption");
  caption.textContent = byColor
    ? "Net credits per second for three inputs of the same Kyber color. Red is projected."
    : "Fusion output income minus combined ingredient income at the same variant";
  fusionImpactTable.replaceChildren(caption, header, body);

  const summaryItems = [
    [data.recipe_results.gain, "recipes gain at every documented variant", "gain"],
    [data.recipe_results.loss, "recipes lose at every documented variant", "loss"],
    [data.recipe_results.mixed, "recipes change result by variant", "mixed"],
    [2, "droid slots freed by each fusion", "slots"],
  ];
  fusionImpactSummary.replaceChildren(...summaryItems.map(([number, label, type]) => {
    const item = document.createElement("div");
    item.className = `impact-summary-${type}`;
    item.append(textElement("strong", "", number), textElement("span", "", label));
    return item;
  }));
}

function renderShopping() {
  const items = fusionData.shopping.map((item) => {
    const row = document.createElement("div");
    row.className = `shopping-item rarity-${item.rarity.toLowerCase()}`;
    row.append(
      portrait(item.name, "ingredient-portrait"),
      textElement("span", "shopping-name", item.name),
      textElement("strong", "shopping-count", `×${item.quantity}`),
    );
    return row;
  });
  shoppingGrid.replaceChildren(...items);
}

function renderChipCosts(data) {
  const header = document.createElement("thead");
  const headerRow = document.createElement("tr");
  const rarityHeader = textElement("th", "", "Rarity");
  rarityHeader.scope = "col";
  headerRow.append(rarityHeader);
  data.qualities.forEach((quality) => {
    const cell = textElement("th", `quality-${quality.toLowerCase()}`, quality);
    cell.scope = "col";
    headerRow.append(cell);
  });
  header.append(headerRow);

  const body = document.createElement("tbody");
  data.rarities.forEach((rarity) => {
    const row = document.createElement("tr");
    const label = textElement("th", `rarity-${rarity.toLowerCase()}`, rarity);
    label.scope = "row";
    row.append(label);
    data.qualities.forEach((quality) => {
      const cost = data.costs[rarity][quality];
      row.append(textElement("td", cost ? "" : "unavailable", cost ? `${cost.toLocaleString()} chips` : "Not used"));
    });
    body.append(row);
  });

  const caption = document.createElement("caption");
  caption.textContent = `Droid Tycoon Update ${data.update} chip costs`;
  chipCostTable.replaceChildren(caption, header, body);
}

async function copyShoppingList() {
  const lines = [
    "Droid Advisor Fusion Shopping List",
    ...fusionData.shopping.map((item) => `${item.name} x${item.quantity}`),
    `Total: ${fusionData.totals.droid_units} droid units`,
  ];
  try {
    await navigator.clipboard.writeText(lines.join("\n"));
    copyButton.textContent = "Copied";
  } catch {
    copyButton.textContent = "Copy unavailable";
  }
  setTimeout(() => { copyButton.textContent = "Copy shopping list"; }, 1600);
}

async function loadFusionData() {
  try {
    const [fusionResponse, chipResponse, impactResponse, kyberResponse, rosterResponse] = await Promise.all([
      fetch("/assets/fusion-recipes.json?v=fusion-20261220"),
      fetch("/assets/upgrade-chip-costs.json?v=fusion-20261220"),
      fetch("/assets/fusion-profitability.json?v=fusion-20261220"),
      fetch("/assets/fusion-kyber.json?v=fusion-20261220"),
      fetch("/assets/all-droid-income.json?v=traits-20261223"),
    ]);
    if (!fusionResponse.ok) throw new Error(`Fusion request failed: ${fusionResponse.status}`);
    if (!chipResponse.ok) throw new Error(`Chip-cost request failed: ${chipResponse.status}`);
    if (!impactResponse.ok) throw new Error(`Fusion-impact request failed: ${impactResponse.status}`);
    if (!kyberResponse.ok || !rosterResponse.ok) throw new Error("Failed to load portrait and Kyber data");
    kyber = await kyberResponse.json();
    colors = Object.keys(kyber.multipliers);
    configurePortraits(kyber.portraits, (await rosterResponse.json()).droids);
    fusionData = await fusionResponse.json();
    const chipCostData = await chipResponse.json();
    impactData = await impactResponse.json();
    setupRecipes();
    renderFusionIncome();
    renderFusionImpact(impactData);
    renderShopping();
    renderChipCosts(chipCostData);
    copyButton.addEventListener("click", copyShoppingList);
    alignHashTarget();
  } catch (error) {
    groups.textContent = "Fusion recipes could not be loaded. Please refresh the page.";
    shoppingGrid.textContent = "Shopping list unavailable.";
    fusionIncomeTable.replaceChildren(textElement("caption", "", "Fusion income unavailable."));
    fusionImpactTable.replaceChildren(textElement("caption", "", "Fusion income comparison unavailable."));
    fusionImpactSummary.textContent = "Fusion comparison unavailable.";
    chipCostTable.replaceChildren(textElement("caption", "", "Upgrade-chip costs unavailable."));
    console.error(error);
  }
}

window.addEventListener("load", alignHashTarget);
window.addEventListener("hashchange", alignHashTarget);
loadFusionData();
