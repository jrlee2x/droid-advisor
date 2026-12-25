function downloadQuickList(cycle, maxRank, groups, fusionOnly) {
  const canvas = document.createElement("canvas");
  const columnWidth = 464;
  const rowHeight = 34;
  const width = groups.length * columnWidth + 16;
  const noteHeight = 22;
  const groupHeight = group => group.records.reduce((sum, row) =>
    sum + rowHeight + (row.uses.length + row.coverage.length) * noteHeight, 0);
  const height = 244 + Math.max(...groups.map(groupHeight));
  canvas.width = width * 1.5;
  canvas.height = Math.ceil(height * 1.5);
  const context = canvas.getContext("2d");
  context.scale(1.5, 1.5);
  const theme = getComputedStyle(document.documentElement);
  const color = name => theme.getPropertyValue("--" + name);
  function label(text, left, top, size, fill, maxWidth, align = "left") {
    context.font = `bold ${size}px Arial`;
    context.fillStyle = fill;
    context.textAlign = align;
    context.fillText(text, left, top, maxWidth);
  }

  context.fillStyle = color("bg");
  context.fillRect(0, 0, width, height);
  context.drawImage(document.querySelector(".brand img"), 16, 10, 76, 76);
  label(fusionOnly ? "FUSION INGREDIENTS" : "KEEP / SELL QUICK LIST", 104, 43, 30, color("white"), width - 120);
  label(`PATH ${cycle}  •  MAX RANK RB${maxRank}`, 105, 72, 18, color("cyan"), width - 121);
  context.fillStyle = color("orange");
  context.fillRect(16, 95, width - 32, 3);

  const cards = document.querySelectorAll("#quick-grid .quick-card");
  groups.forEach((group, index) => {
    const {rarity, records} = group;
    const card = cards[index];
    const accent = getComputedStyle(card).getPropertyValue("--rarity-color");
    const left = 16 + index * columnWidth;
    const right = left + columnWidth - 16;
    context.beginPath();
    context.roundRect(left, 114, right - left, 58 + groupHeight(group), 14);
    context.fillStyle = color("panel-solid");
    context.fill();
    context.lineWidth = 2;
    context.strokeStyle = accent;
    context.stroke();
    label(`${rarity}  •  ${records.length}`, left + 14, 147, 21, accent, 208);
    label(card.querySelector(".quick-clear").textContent, right - 14, 146, 15, color("white"), 194, "right");
    const rows = card.querySelectorAll("li");
    let top = 178;
    records.forEach((record, rowIndex) => {
      const row = rows[rowIndex];
      const variant = getComputedStyle(row).getPropertyValue("--quality-color");
      label(record.name, left + 14, top, 17, variant, 202);
      label(row.querySelector(".quick-quality").textContent, right - 81, top, 14, color("muted"), 143, "right");
      label(`RB${record.last}`, right - 14, top, 17, color("white"), 58, "right");
      for (const use of record.uses) {
        top += noteHeight;
        const type = use.rank > maxRank ? "LATER FUSION" : "FUSION";
        const note = `${type} RB${use.rank}   •   ${use.quantity}× for ${use.output}   •   ${finishName(use.quality)} output`;
        label(note, left + 14, top, 14, color("fusion-amber"), right - left - 28);
      }
      for (const use of record.coverage) {
        top += noteHeight;
        const note = `Optional RB${use.rank}   •   Covers ${use.name} at ${finishName(use.quality)}`;
        label(note, left + 14, top, 14, color("coverage-mint"), right - left - 28);
      }
      top += rowHeight;
    });
  });
  label("RB = LAST TARGET OR RECIPE WITHIN YOUR MAX RANK   •   MINT = OPTIONAL SUBSTITUTE", width / 2, height - 40, 15, color("white"), width - 32, "center");
  label("Save the listed copies if you still need to craft the output.", width / 2, height - 17, 15, color("fusion-amber"), width - 32, "center");

  canvas.toBlob(blob => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `rebirth-${fusionOnly ? "ingredients" : "quick-list"}-path-${cycle}-rb${maxRank}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  });
}
