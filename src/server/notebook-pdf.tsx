import "server-only";
import { Document, G, Line, Page, Path, Rect, Svg, Text, renderToBuffer } from "@react-pdf/renderer";
import { PAGE_H, PAGE_W, paperLines, strokePaths, type Paper, type Stroke } from "@/lib/ink";

/** Le carnet en PDF : une page par page écrite, l'écriture en tracés nets. */
export async function notebookPdf(name: string, pages: { date: string; paper: Paper; strokes: Stroke[] }[]) {
  const W = 595.28, H = (W * PAGE_H) / PAGE_W;
  return renderToBuffer(
    <Document title={`Carnet — ${name}`} creator="Skydev" producer="Skydev">
      {pages.map((p, i) => (
        <Page key={i} size={[W, H + 26]} style={{ backgroundColor: "#ffffff" }}>
          <Svg viewBox={`0 0 ${PAGE_W} ${PAGE_H}`} style={{ width: W, height: H }}>
            <Rect x={0} y={0} width={PAGE_W} height={PAGE_H} fill="#ffffff" />
            <G>{paperLines(p.paper).map(([x1, y1, x2, y2], k) => <Line key={k} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#dfe3f0" strokeWidth={1.2} />)}</G>
            {[...p.strokes].sort((a, b) => (a.t === b.t ? 0 : a.t === "h" ? -1 : 1)).flatMap((s, k) => strokePaths(s).map((q, j) => <Path key={`${k}-${j}`} d={q.d} fill="none" stroke={q.color} strokeWidth={q.w} strokeLinecap="round" strokeLinejoin="round" strokeOpacity={q.opacity} />))}
          </Svg>
          <Text style={{ fontSize: 8, color: "#615d70", fontFamily: "Helvetica", textAlign: "center", marginTop: 6 }}>{`${name} · ${p.date.split("-").reverse().join("/")} · ${i + 1}/${pages.length}`}</Text>
        </Page>
      ))}
    </Document>,
  );
}
