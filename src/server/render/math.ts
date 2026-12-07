// Renders LaTeX to a standalone SVG string with MathJax (no browser needed).
import { mathjax } from "mathjax-full/js/mathjax.js";
import { TeX } from "mathjax-full/js/input/tex.js";
import { SVG } from "mathjax-full/js/output/svg.js";
import { liteAdaptor } from "mathjax-full/js/adaptors/liteAdaptor.js";
import { RegisterHTMLHandler } from "mathjax-full/js/handlers/html.js";
import { AllPackages } from "mathjax-full/js/input/tex/AllPackages.js";

export class MathError extends Error {}

const EX_PX = 9; // pixels per ex at our board scale

const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);
const doc = mathjax.document("", {
  InputJax: new TeX({ packages: AllPackages.filter((p: string) => p !== "bussproofs") }),
  OutputJax: new SVG({ fontCache: "none" }),
});

export function texToSvg(latex: string, display = true): { svg: string; width: number; height: number } {
  const node = doc.convert(latex, { display });
  const html = adaptor.outerHTML(node);
  if (html.includes("data-mjx-error") || html.includes("merror")) {
    const m = html.match(/data-mjx-error="([^"]*)"/);
    throw new MathError(`LaTeX error: ${m?.[1] ?? "could not parse"} in "${latex}"`);
  }
  const svgMatch = html.match(/<svg[\s\S]*<\/svg>/);
  if (!svgMatch) throw new MathError(`LaTeX produced no SVG: "${latex}"`);
  let svg = svgMatch[0];
  const w = parseFloat(svg.match(/width="([\d.]+)ex"/)?.[1] ?? "0") * EX_PX;
  const h = parseFloat(svg.match(/height="([\d.]+)ex"/)?.[1] ?? "0") * EX_PX;
  svg = svg
    .replace(/width="[\d.]+ex"/, `width="${w.toFixed(1)}"`)
    .replace(/height="[\d.]+ex"/, `height="${h.toFixed(1)}"`)
    .replace(/style="[^"]*"/, "");
  if (!svg.includes('xmlns="http://www.w3.org/2000/svg"')) svg = svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  // MathJax uses currentColor; images rendered standalone need a concrete color
  svg = svg.replace(/currentColor/g, "#212529");
  // table rules are styled by MathJax's stylesheet, which a standalone image lacks: without it the frame is a filled
  // black box and the lines have no width
  svg = svg
    .replace(/<rect data-frame="true"/g, '<rect data-frame="true" fill="none" stroke-width="40"')
    .replace(/<line data-line="([vh])"/g, '<line data-line="$1" stroke-width="40"');
  return { svg, width: Math.round(w), height: Math.round(h) };
}
