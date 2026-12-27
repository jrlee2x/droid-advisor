"""Print the six paths side by side from the verified website build."""
from pathlib import Path
import json, sys
from PIL import ImageDraw
out = Path(__file__).resolve().parent / "charts"
sys.path.insert(0, str(out.parents[2]))
from droid_advisor.build_rebirth_chart import starfield, fitted_logo, font, INK, CYAN, ORANGE, MUTED, PANEL, QUALITY_COLORS
ranks = json.loads((out / "rebirth-ranks.json").read_text())
image = starfield((2020, 1170), 261255)
draw = ImageDraw.Draw(image)
logo = fitted_logo((132,132))
image.paste(logo,(36,22),logo)
face = {size:font("ariblk.ttf" if size in (58,32,29,27,24) else "arialbd.ttf", size)
        for size in (58,32,29,27,24,25,23,22,21,20,19)}
def label(x, y, value, size, color=INK, anchor="lm"):
    draw.text((x,y),value,fill=color,font=face[size],anchor=anchor)
label(196,51,"DROID ADVISOR",27,CYAN)
label(193,109,"REBIRTHS 51–55",58)
label(1982,53,"KYBER MINIMUMS",24,CYAN,"rm")
label(1982,92,"Purple+ accepts Purple, Yellow or Red. Yellow+ accepts Yellow or Red.",23,INK,"rm")
label(1982,128,"Each path needs four Red Kyber droids.",23,QUALITY_COLORS["KYBER_RED"],"rm")
draw.line((36,172,1984,172),width=4,fill=ORANGE)
for path in range(1,7):
    top=302+(path-1)*132
    draw.rounded_rectangle((36,top,173,top+122),radius=15,fill="#10283f",outline="#275071",width=2)
    label(105,top+40,"PATH",21,CYAN,"mm")
    label(105,top+81,str(path),32,INK,"mm")
for col,rank in enumerate(range(51,56)):
    left=188+col*361
    right=left+350
    row=ranks["1"][rank-1]
    assert row["rank"]==rank
    label(left+13,220,"RB"+str(rank),32)
    label(right-14,220,row["cost"]+" credits",23,ORANGE,"rm")
    label(left+13,263,f"{row['nova']} Nova",21,"#64e2a2")
    label(right-14,263,f"Super {row['srb']['nova']:,}",21,ORANGE,"rm")
    for path in range(1,7):
        top=302+(path-1)*132
        info=ranks[str(path)][rank-1]
        assert (row["cost"],row["nova"],row["srb"]) == (info["cost"],info["nova"],info["srb"])
        draw.rounded_rectangle((left,top,right,top+122),radius=14,fill=PANEL,outline="#254561",width=2)
        for i,droid in enumerate(info["droids"]):
            q=droid["quality"]
            color=QUALITY_COLORS[q]
            name=droid["name"]
            minimum={"KYBER_PURPLE":"Purple+", "KYBER_YELLOW":"Yellow+", "KYBER_RED":"Red"}[q]
            y=top+25+i*36
            assert draw.textlength(name,font=face[22])+draw.textlength(minimum,font=face[20])<289
            draw.ellipse((left+15,y-6,left+27,y+6),fill=color)
            label(left+39,y,name,22,INK)
            label(right-17,y,minimum,20,color,"rm")
label(36,1124,"Nova is earned when you reach a rank. Super shows the separate payout for resetting at that rank.",22,MUTED)
label(1982,1124,"DROID TYCOON   /   v1.43   /   DEC 26, 2026",21,CYAN,"rm")
image.save(out/"Droid-Advisor-RB51-55.png",optimize=True)
for quality in [89,85,81,77,73,69]:
    web=out/"Droid-Advisor-RB51-55-web.webp"
    image.save(web,quality=quality,method=6)
    if web.stat().st_size < 250000: break
print(web,web.stat().st_size)
