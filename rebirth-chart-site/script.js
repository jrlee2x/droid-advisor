const viewButtons = [...document.querySelectorAll("[data-view]")];
const quickButtons = [...document.querySelectorAll("[data-quick-cycle]")];
const image = document.querySelector("#chart-image");
const frame = document.querySelector("#chart-frame");
const download = document.querySelector("#download-link");
const quickDownload = document.querySelector("#quick-download-link");
const filteredDownload = document.querySelector("#quick-download-filtered");
const quickMaxRank = document.querySelector("#quick-max-rank");
const fusionOnly = document.querySelector("#fusion-only");
const quickSummary = document.querySelector("#quick-summary");
const quickGrid = document.querySelector("#quick-grid");
const rarityOrder = ["COMMON", "RARE", "EPIC", "LEGENDARY", "MYTHIC"];

let quickData = null;
let activeQuickCycle = "1";
let activeView = "1";
let ranks;
const pathRecipes = new Map();
const results = document.querySelector("#rank-results");
const search = document.querySelector("#rank-search");
const count = document.querySelector("#rank-count");
const rankTools = document.querySelector("#rank-tools");
const expandRanks = document.querySelector("#rank-expand");
const collapseRanks = document.querySelector("#rank-collapse");
const rankSections = ".rank-range, .path-group";
const openSections = new Set();
const tierStates = new Map();
const rangeSize = 10;
const lateRanks = document.querySelector("#late-ranks");
const launch = document.querySelector("#rank-launch");
const untilLaunch = Date.parse(launch.querySelector("time").dateTime) - Date.now();
if (untilLaunch <= 0) launch.hidden = true;
else setTimeout(() => { launch.hidden = true; }, untilLaunch);

function finishName(quality) {
  return {KYBER_BLUE: "Kyber Blue+", KYBER_PURPLE: "Kyber Purple+", KYBER_YELLOW: "Kyber Yellow+", KYBER_RED: "Kyber Red"}[quality] || pretty(quality);
}

// Index only outputs actually required on this path. Ingredients carry counts per craft.
function indexRecipes(path, entries) {
  const byInput = new Map();
  const lastTarget = new Map();
  const substitutes = new Map();
  for (const {rank, droids} of entries) {
    for (const {name: output, quality, ingredients, coverage} of droids) {
      lastTarget.set(canonical(output), rank);
      if (!ingredients) continue;
      // The quick list starts with the first named use. Substitutions never change its last rank.
      if (!substitutes.has(output)) substitutes.set(output, coverage);
      for (const [input, quantity] of Object.entries(ingredients)) {
        const key = canonical(input);
        if (!byInput.has(key)) byInput.set(key, []);
        byInput.get(key).push({rank, output, quality, ingredients, quantity});
      }
    }
  }
  pathRecipes.set(path, {byInput, lastTarget, substitutes});
}

function recipesFor(path, name) {
  return pathRecipes.get(path).byInput.get(canonical(name)) || [];
}

function coverageDetails(name, coverage) {
  const details = document.createElement("details");
  details.className = "coverage-use";
  const summary = document.createElement("summary");
  const label = makeTextElement("span", "", "Optional substitute");
  for (const use of coverage) {
    label.append(makeTextElement("span", "coverage-item",
      `RB${use.rank} · ${use.name} · ${finishName(use.quality)}`));
  }
  summary.append(label);
  const hint = coverage.length === 1
    ? `${name} can fill the ${coverage[0].name} slot if it meets the minimum above. If you already have a qualifying ${coverage[0].name}, you can skip this substitute.`
    : `${name} can fill any listed slot if it meets that slot’s minimum. You can also use the named droid.`;
  details.append(summary, makeTextElement("p", "fusion-hint", hint));
  return details;
}

function fusionDetails(path, name, uses, maxRank, afterRank = 0) {
  const details = document.createElement("details");
  details.className = "fusion-use";
  const directLast = pathRecipes.get(path).lastTarget.get(canonical(name));
  const later = uses.every(use => use.rank > maxRank);
  const title = later ? "Later fusion" : directLast <= afterRank ? "Fusion only" : "Fusion";
  const ranksLabel = uses.map(use => !later && use.rank > maxRank ? `later RB${use.rank}` : `RB${use.rank}`).join(", ");
  const summary = makeTextElement("summary", "", `${title} · ${ranksLabel}`);
  summary.setAttribute("aria-label", `${name} · ${title} · ${ranksLabel} · Recipes`);
  details.append(summary);
  for (const use of uses) {
    const recipe = document.createElement("div");
    recipe.className = "fusion-recipe";
    if (use.rank > maxRank) {
      recipe.classList.add("beyond-limit");
      recipe.append(makeTextElement("small", "fusion-later", `Beyond RB${maxRank}`));
    }
    const equation = Object.entries(use.ingredients).map(([part, qty]) => `${qty}× ${part}`).join(" + ");
    recipe.append(makeTextElement("strong", "", `RB${use.rank} · ${use.output}`),
      makeTextElement("span", "fusion-finish", `${finishName(use.quality)} output`),
      makeTextElement("span", "fusion-inputs", equation));
    details.append(recipe);
  }
  const overlap = directLast >= uses[0].rank;
  const note = overlap
    ? `You also need ${name} for rebirth at RB${directLast}. Check which copies to use before fusing.`
    : "Save these inputs if you still need to craft the output. Check the machine preview.";
  details.append(makeTextElement("p", "fusion-hint", note));
  return details;
}

function rankCard(cycle, entry) {
  const card = document.createElement("article");
  card.className = "rank-card";
  const header = document.createElement("header");
  header.append(makeTextElement("h3", "", `RB${entry.rank}`),
    makeTextElement("span", "cycle-label", `Path ${cycle}`),
    makeTextElement("strong", "cost", `${entry.cost} credits`));
  card.append(header);
  for (const droid of entry.droids) {
    const row = document.createElement("div");
    row.className = `target rarity-${droid.rarity.toLowerCase()} quality-${droid.quality.toLowerCase()}`;
    const label = document.createElement("div");
    const quality = finishName(droid.quality);
    label.append(makeTextElement("strong", "target-name", droid.name),
      makeTextElement("span", "finish", quality), makeTextElement("span", "tier", pretty(droid.rarity)));
    const uses = recipesFor(cycle, droid.name).filter(use => use.rank > entry.rank);
    row.append(portrait(droid.name, "output-portrait"), label);
    if (droid.next_rebirth) row.append(makeTextElement("span", "next", `Next RB${droid.next_rebirth}`));
    else if (!uses.length && !droid.coverage?.length) row.append(makeTextElement("span", "sell", "Sell"));
    if (uses.length) row.append(fusionDetails(cycle, droid.name, uses, ranks[cycle].length, entry.rank));
    if (droid.coverage?.length) row.append(coverageDetails(droid.name, droid.coverage));
    card.append(row);
  }
  const rewards = document.createElement("div");
  rewards.className = "rewards";
  const bonus = entry.srb;
  rewards.append(makeTextElement("strong", "", `${entry.nova} Nova`),
    makeTextElement("strong", "super", bonus ? `Super: ${bonus.nova} Nova` : "Super starts at RB12"));
  if (bonus) rewards.append(makeTextElement("span", "bonus", `+${bonus.credit_percent}% credits / +${bonus.xp_percent}% XP`));
  card.append(rewards);
  return card;
}

function rankSection(className, key, title, note) {
  const section = document.createElement("details");
  section.className = className;
  const summary = document.createElement("summary");
  const heading = makeTextElement("h2", "", title);
  heading.append(makeTextElement("span", "", note));
  summary.append(heading);
  section.append(summary);
  // Opening search results must not change the ranges the player was browsing.
  if (key) section.dataset.section = key;
  section.open = !key || openSections.has(key);
  return section;
}

function rankGrid(cycle, entries) {
  const grid = document.createElement("div");
  grid.className = "rank-grid";
  grid.append(...entries.map(entry => rankCard(cycle, entry)));
  return grid;
}

function updateRankTools() {
  const groups = [...results.querySelectorAll(rankSections)];
  rankTools.hidden = !groups.length;
  expandRanks.disabled = groups.every(group => group.open);
  collapseRanks.disabled = !groups.some(group => group.open);
}

function setRanksOpen(open) {
  // Leave individual recipe and substitute notes untouched.
  for (const section of results.querySelectorAll(rankSections)) section.open = open;
  updateRankTools();
}

function renderRanks() {
  if (!ranks) return;
  closePortrait();
  const query = canonical(search.value);
  const creditMatch = document.querySelector("#credit-match");
  const creditQuery = /PROTOCOL|COMPANION|CREDIT|MULTIPLIER|OVERCLOCK/.test(query);
  creditMatch.hidden = !creditQuery && roster.get(query)?.role !== "PROTOCOL";
  if (creditQuery) revealReference("#credit-multipliers");
  const range = search.value.trim().match(/^(?:RB|RANK)?\s*(\d+)\s*[-–]\s*(?:RB)?\s*(\d+)$/i);
  const rank = query.match(/^(?:RB|RANK)?(\d+)$/);
  const color = query.match(/^(?:KYBER)?(BLUE|PURPLE|YELLOW|RED)(?:KYBER)?$/);
  lateRanks.setAttribute("aria-pressed", String(Number(range?.[1]) === 51 && Number(range[2]) === 55));
  const fragment = document.createDocumentFragment();
  let total = 0;
  for (const [cycle, entries] of Object.entries(ranks)) {
    if (activeView !== "all" && cycle !== activeView) continue;
    const matches = query ? entries.filter(entry => {
      if (range) return entry.rank >= Number(range[1]) && entry.rank <= Number(range[2]);
      if (rank) return entry.rank === Number(rank[1]);
      if (color) return entry.droids.some(droid => droid.quality === "KYBER_" + color[1]);
      return entry.droids.some(droid => canonical(droid.name).includes(query));
    }) : entries;
    if (!matches.length) continue;
    total += matches.length;
    let parent = fragment;
    if (activeView === "all") {
      const note = query ? `${matches.length} ${matches.length === 1 ? "match" : "matches"}`
        : `RB${entries[0].rank} – RB${entries.at(-1).rank}`;
      parent = rankSection("path-group", query ? null : cycle, `Path ${cycle}`, note);
      fragment.append(parent);
    }
    if (query) {
      parent.append(rankGrid(cycle, matches));
      continue;
    }
    for (let start = 0; start < entries.length; start += rangeSize) {
      const batch = entries.slice(start, start + rangeSize);
      const first = batch[0], last = batch.at(-1);
      const section = rankSection("rank-range", `${activeView}-${cycle}-${first.rank}`,
        `RB${first.rank} – RB${last.rank}`, `${first.cost} – ${last.cost} credits`);
      section.append(rankGrid(cycle, batch));
      parent.append(section);
    }
  }
  count.textContent = `${total} rebirth ${total === 1 ? "target" : "targets"}`;
  if (!total && creditMatch.hidden) fragment.append(makeTextElement("p", "empty", "No matches. Try another name, rank or path."));
  results.replaceChildren(fragment);
  updateRankTools();
}

function showView(view) {
  activeView = view;
  const isAll = view === "all";
  image.src = isAll
    ? "/assets/droid-advisor-all-rebirth-cycles.png?v=rb55-20261226"
    : `/assets/rebirth-cycle-${view}.png?v=rb55-20261226`;
  image.alt = isAll
    ? "All six Droid Advisor rebirth paths from RB1 through RB55"
    : `Droid Advisor rebirth Path ${view} from RB1 through RB55`;
  download.href = image.src;
  download.download = isAll ? "droid-advisor-all-rebirth-paths.png" : `rebirth-path-${view}.png`;
  download.textContent = isAll ? "Download full chart" : `Download Path ${view}`;
  frame.classList.toggle("all", isAll);
  frame.scrollTo({ top: 0, left: 0, behavior: "smooth" });
  viewButtons.forEach((button) => {
    const active = button.dataset.view === view;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  if (!isAll) setQuickCycle(view);
  renderRanks();
}

function makeTextElement(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function recordsThrough(records, maxRank) {
  return records.map(record => {
    if (record.last <= maxRank) return record;
    const use = record.earlier.findLast(entry => entry.last <= maxRank);
    return use && { name: record.name, ...use };
  }).filter(Boolean).sort((left, right) => left.last - right.last);
}

function renderQuickCards() {
  if (!quickData) return;
  closePortrait();
  const cycle = activeQuickCycle;
  const maxRank = Number(quickMaxRank.value);
  const fullList = maxRank === ranks[cycle].length && !fusionOnly.checked;
  const groups = rarityOrder.map(rarity => ({
    rarity, records: recordsThrough(quickData[cycle][rarity], maxRank)
      .map(record => ({
        ...record, uses: recipesFor(cycle, record.name),
        coverage: pathRecipes.get(cycle).substitutes.get(record.name) || [],
      }))
      .filter(record => !fusionOnly.checked || record.uses.length),
  })).filter(group => group.records.length);
  const total = groups.reduce((sum, group) => sum + group.records.length, 0);
  const noun = fusionOnly.checked ? "fusion ingredient" : "droid";
  quickSummary.textContent = `Path ${cycle} · ${total} ${noun}${total === 1 ? "" : "s"} through RB${maxRank}`;
  quickDownload.hidden = !fullList;
  filteredDownload.hidden = fullList || !total;
  filteredDownload.textContent = `Download Path ${cycle} through RB${maxRank}`;
  filteredDownload.onclick = () => downloadQuickList(cycle, maxRank, groups, fusionOnly.checked);
  if (!total) {
    quickGrid.style.removeProperty("--tiers");
    quickGrid.replaceChildren(makeTextElement("p", "empty", "No fusion ingredients in this range. Raise the max rank or clear the filter."));
    return;
  }
  // On phones the five columns stack into a very long list. Start with just their titles.
  const compact = matchMedia("(max-width: 560px)").matches && !fusionOnly.checked && groups.length > 1;
  const cards = groups.map(({ rarity, records }) => {
    const tierLast = records[records.length - 1].last;
    const card = document.createElement("details");
    card.className = `quick-card rarity-${rarity.toLowerCase()}`;
    const initiallyOpen = tierStates.get(rarity) ?? !compact;
    card.open = initiallyOpen;
    card.addEventListener("toggle", () => {
      // Ignore the toggle fired when an open card is first created.
      if (card.isConnected && (card.open !== initiallyOpen || tierStates.has(rarity))) {
        tierStates.set(rarity, card.open);
      }
    });

    const header = document.createElement("summary");
    header.append(
      makeTextElement("h3", "", `${rarity} • ${records.length}`),
      makeTextElement(
        "span",
        "quick-clear",
        `Last use RB${tierLast}`,
      ),
    );
    card.append(header);

    const list = document.createElement("ul");
    records.forEach((record) => {
      const row = document.createElement("li");
      row.className = `quality-${record.quality.toLowerCase()}`;
      const variant = record.direct_last ? finishName(record.quality).toUpperCase() : "INGREDIENT ONLY";
      const direct = record.direct_last && record.direct_last < record.last ? ` · TO RB${record.direct_last}` : "";
      row.append(
        portrait(record.name, "ingredient-portrait"),
        makeTextElement("span", "quick-name", record.name),
        makeTextElement("span", "quick-quality", variant + direct),
        makeTextElement("strong", "quick-last", `RB${record.last}`),
      );
      if (record.uses.length) {
        row.append(fusionDetails(cycle, record.name, record.uses, maxRank));
      }
      if (record.coverage.length) row.append(coverageDetails(record.name, record.coverage));
      list.append(row);
    });
    card.append(list);
    return card;
  });
  quickGrid.style.setProperty("--tiers", cards.length);
  quickGrid.replaceChildren(...cards);
}

function setQuickCycle(cycle) {
  activeQuickCycle = cycle;
  quickButtons.forEach((button) => {
    const active = button.dataset.quickCycle === cycle;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  quickDownload.href = `/assets/rebirth-quick-list-cycle-${cycle}.png?v=rb55-20261226`;
  quickDownload.download = `rebirth-quick-list-path-${cycle}.png`;
  quickDownload.textContent = `Download Path ${cycle} quick list`;
  renderQuickCards();
}

async function loadQuickLists() {
  quickGrid.textContent = "Loading quick list…";
  try {
    const response = await fetch("/assets/rebirth-quick-lists.json?v=rb55-20261226");
    if (!response.ok) throw new Error(`Quick-list request failed: ${response.status}`);
    quickData = await response.json();
    for (const { rank } of ranks[activeQuickCycle]) {
      quickMaxRank.add(new Option(`RB${rank}`, rank));
    }
    const limit = initial.get("max");
    quickMaxRank.value = [...quickMaxRank.options].some(option => option.value === limit)
      ? limit : String(ranks[activeQuickCycle].length);
    fusionOnly.checked = initial.get("ingredients") === "1";
    quickMaxRank.disabled = false;
    setQuickCycle(activeQuickCycle);
    alignReference();
  } catch (error) {
    quickGrid.textContent = "The quick list could not be loaded. Please refresh the page.";
    console.error(error);
  }
}

function revealReference(hash) {
  const target = document.getElementById(hash === "#trait-guide" ? "iconic-traits" : hash.slice(1));
  if (!target) return;
  for (let parent = target; parent; parent = parent.parentElement) {
    if (parent.matches("details")) parent.open = true;
  }
  if (target.id === "credit-multipliers") {
    for (const panel of target.querySelectorAll(".credit-panel")) panel.open = true;
  }
  if (target.closest("#iconic-traits")) selectTraitView(hash === "#trait-guide" || !!target.closest("#trait-guide"));
  return target;
}

// Fragment navigation can use the old page height before a panel opens or the cards load.
function alignReference() {
  revealReference(location.hash)?.scrollIntoView({behavior: "instant"});
}

// Also open the panel when a previously followed link is clicked a second time.
document.addEventListener("click", event => {
  const link = event.target.closest("a[href^='#']");
  if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey) revealReference(link.hash);
});
window.addEventListener("hashchange", alignReference);
revealReference(location.hash);

// When a long section folds under a pinned heading, keep that heading in view.
document.addEventListener("click", event => {
  const header = event.target.closest(":is(.rank-range, .path-group, .reference, .quick-card, .credit-panel) > summary");
  if (!header) return;
  const section = header.parentElement;
  const box = header.getBoundingClientRect();
  const pinned = box.top - section.getBoundingClientRect().top > 2;
  const low = box.bottom > window.innerHeight - Math.min(400, window.innerHeight / 2);
  if (section.open ? pinned : low) {
    requestAnimationFrame(() => section.scrollIntoView({block: "start", behavior: "instant"}));
  }
});

results.addEventListener("toggle", event => {
  const section = event.target;
  if (!section.matches(rankSections)) return;
  const key = section.dataset.section;
  if (key) {
    if (section.open) openSections.add(key);
    else openSections.delete(key);
  }
  updateRankTools();
}, true);
expandRanks.addEventListener("click", () => setRanksOpen(true));
collapseRanks.addEventListener("click", () => setRanksOpen(false));
viewButtons.forEach((button) => button.addEventListener("click", () => showView(button.dataset.view)));
quickButtons.forEach((button) => button.addEventListener("click", () => setQuickCycle(button.dataset.quickCycle)));
quickMaxRank.addEventListener("change", renderQuickCards);
fusionOnly.addEventListener("change", renderQuickCards);
lateRanks.addEventListener("click", () => {
  search.value = lateRanks.getAttribute("aria-pressed") === "true" ? "" : "RB51-55";
  renderRanks();
});
search.addEventListener("input", () => {
  document.querySelector("#rebirth-paths").open = true;
  renderRanks();
});
const initial = new URLSearchParams(location.search);
search.value = initial.get("search") || "";
showView(viewButtons.find(button => button.dataset.view === initial.get("path"))?.dataset.view || activeView);

async function loadChart() {
  try {
    const [files, catalog, data] = await Promise.all(["rebirth-portraits", "all-droid-income", "rebirth-ranks"].map(async name => {
      const version = name === "all-droid-income" ? "traits-20261223" : "rb55-20261226";
      const response = await fetch(`/assets/${name}.json?v=${version}`);
      if (!response.ok) throw new Error(`Failed to load ${name}: ${response.status}`);
      return response.json();
    }));
    configurePortraits(files, catalog.droids);
    ranks = data;
    for (const [path, entries] of Object.entries(ranks)) indexRecipes(path, entries);
    renderRanks();
    loadQuickLists();
  } catch (error) {
    count.textContent = "Interactive chart unavailable. Open the printable chart below.";
    document.querySelector("#print-chart").open = true;
    console.error(error);
  }
}

loadChart();
