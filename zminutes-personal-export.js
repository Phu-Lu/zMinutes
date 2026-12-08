/* Self-contained DOCX: rich text and embedded PNG images, never audio. */
(() => {
  const x = ZM.esc;
  ZM.personalWord = async (note) => {
    const files = {},
      relationships = [],
      pictures = new Map();
    let imageId = 0;
    const referenced = ZMinutesModel.notePhotoIds(note.noteDoc);
    for (const photo of note.photos.filter((p) => referenced.has(p.id))) {
      const media = await ZMinutesStore.get("media", photo.mediaId);
      if (!media)
        throw new Error(
          "A note picture is unavailable. Restore it before exporting.",
        );
      const image = new Image(),
        url = URL.createObjectURL(media.blob);
      image.src = url;
      try {
        await image.decode();
        const canvas = document.createElement("canvas");
        const ratio = Math.min(1, 1600 / image.naturalWidth);
        canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
        canvas
          .getContext("2d")
          .drawImage(image, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise((resolve) =>
          canvas.toBlob(resolve, "image/png"),
        );
        if (!blob) throw new Error("Could not export picture.");
        const id = ++imageId,
          name = `image${id}.png`,
          width = Math.min(540, canvas.width),
          height = (canvas.height * width) / canvas.width;
        files["word/media/" + name] = new Uint8Array(await blob.arrayBuffer());
        relationships.push(
          `<Relationship Id="img${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${name}"/>`,
        );
        const cx = Math.round(width * 9525),
          cy = Math.round(height * 9525);
        pictures.set(
          photo.id,
          `<w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Picture ${id}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="img${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`,
        );
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    const hex = (v) => {
      const m = String(v || "").match(/^#?([0-9a-f]{6})$/i) || String(v || "").match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i);
      if (!m) return "";
      return (m.length === 4 ? m[1] + m[1] + m[2] + m[2] + m[3] + m[3] : m[1]).toUpperCase();
    };
    const runProps = (marks, extra = "") =>
      marks
        .map((m) => {
          if (m.type === "bold") return "<w:b/>";
          if (m.type === "italic") return "<w:i/>";
          if (m.type === "underline") return '<w:u w:val="single"/>';
          if (m.type === "strike") return "<w:strike/>";
          if (m.type === "code") return '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>';
          if (m.type === "textStyle" && hex(m.attrs?.color)) return `<w:color w:val="${hex(m.attrs.color)}"/>`;
          if (m.type === "highlight") return `<w:shd w:val="clear" w:color="auto" w:fill="${hex(m.attrs?.color) || "FEF08A"}"/>`;
          if (m.type === "link") return '<w:color w:val="1D4ED8"/><w:u w:val="single"/>';
          return "";
        })
        .join("") + extra;
    const text = (value, marks = [], extra = "") =>
      `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>${runProps(marks || [], extra)}</w:rPr><w:t xml:space="preserve">${x(value)}</w:t></w:r>`;
    const inline = (n, extra = "") =>
      n.type === "text"
        ? text(n.text, n.marks, extra)
        : n.type === "hardBreak"
          ? "<w:r><w:br/></w:r>"
          : n.type === "meetingImage"
            ? pictures.get(n.attrs.photoId) || ""
            : (n.content || []).map((child) => inline(child, extra)).join("");
    const HEADING_SIZE = { 1: 36, 2: 30, 3: 26 };
    const paragraph = (n, prefix = "", pPr = "") => {
      const align = { center: "center", right: "right", justify: "both" }[n.attrs?.textAlign] || "";
      const size = n.type === "heading" ? `<w:b/><w:sz w:val="${HEADING_SIZE[n.attrs?.level] || 24}"/>` : "";
      return `<w:p><w:pPr><w:spacing w:after="140"/>${align ? `<w:jc w:val="${align}"/>` : ""}${pPr}</w:pPr>${prefix ? text(prefix) : ""}${inline(n, size)}</w:p>`;
    };
    const cellXml = (cell) =>
      `<w:tc><w:tcPr>${cell.type === "tableHeader" ? '<w:shd w:val="clear" w:color="auto" w:fill="F2EFFE"/>' : ""}</w:tcPr>${(cell.content || []).map((b) => blocks(b)).join("") || "<w:p/>"}</w:tc>`;
    function blocks(n, prefix = "", pPr = "") {
      if (["paragraph", "heading"].includes(n.type)) return paragraph(n, prefix, pPr);
      if (n.type === "horizontalRule")
        return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="1" w:color="CFC8DF"/></w:pBdr></w:pPr></w:p>';
      if (n.type === "codeBlock")
        return `<w:p><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/></w:pPr>${inline(n, '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>')}</w:p>`;
      if (n.type === "blockquote")
        return (n.content || []).map((child) => blocks(child, "", '<w:ind w:left="567"/><w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="7360F2"/></w:pBdr>')).join("");
      if (n.type === "table")
        return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map((s) => `<w:${s} w:val="single" w:sz="4" w:color="CFC8DF"/>`).join("")}</w:tblBorders></w:tblPr>${(n.content || []).map((row) => `<w:tr>${(row.content || []).map(cellXml).join("")}</w:tr>`).join("")}</w:tbl><w:p/>`;
      if (["bulletList", "orderedList", "taskList"].includes(n.type))
        return (n.content || [])
          .map((item, i) =>
            blocks(
              item,
              n.type === "orderedList"
                ? `${i + 1}. `
                : n.type === "taskList"
                  ? item.attrs?.checked
                    ? "☑ "
                    : "☐ "
                  : "• ",
              pPr,
            ),
          )
          .join("");
      return (n.content || [])
        .map((child, i) => blocks(child, i === 0 ? prefix : "", pPr))
        .join("");
    }    files["[Content_Types].xml"] =
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
    files["_rels/.rels"] =
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
    files["word/_rels/document.xml.rels"] =
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      relationships.join("") +
      "</Relationships>";
    files["word/document.xml"] =
      '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body><w:p>' +
      text(note.title || "Untitled note", [{ type: "bold" }]) +
      "</w:p>" +
      blocks(note.noteDoc) +
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1020" w:right="1020" w:bottom="1020" w:left="1020"/></w:sectPr></w:body></w:document>';
    ZM.download(
      ZM.exports.zip(files),
      (note.title || "Untitled note").replace(/[\\/:*?"<>|]/g, "-") + ".docx",
    );
  };
})();
