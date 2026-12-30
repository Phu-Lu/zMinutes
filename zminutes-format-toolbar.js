/* Formatting toolbar shared by Meeting notes and Personal notes.
   Every button runs a Tiptap command on the editor's own document model, so
   formatting is saved, synced, undoable and exported. Nothing edits the
   editor's DOM directly. */
(() => {
  const svg = (d, extra = "") =>
    `<svg viewBox="0 0 24 24" aria-hidden="true" ${extra}>${d}</svg>`;
  const I = {
    bullet: svg('<path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>'),
    ordered: svg('<path d="M9 6h12M9 12h12M9 18h12M3 5h2v4M3 13c0-2 3-2 3 0 0 1-3 3-3 4h3"/>'),
    task: svg('<rect x="3" y="4" width="6" height="6" rx="1"/><path d="m4.5 7 1 1 2-2M12 7h9M3 15h6v6H3zM12 18h9"/>'),
    indent: svg('<path d="m3 8 4 4-4 4M11 6h10M11 12h10M11 18h10"/>'),
    outdent: svg('<path d="M7 8l-4 4 4 4M11 6h10M11 12h10M11 18h10"/>'),
    left: svg('<path d="M3 6h18M3 12h12M3 18h15"/>'),
    center: svg('<path d="M3 6h18M6 12h12M4 18h16"/>'),
    right: svg('<path d="M3 6h18M9 12h12M6 18h15"/>'),
    link: svg('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'),
    table: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16M15 4v16"/>'),
    hr: svg('<path d="M3 12h18"/>'),
    image: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m4 17 5-5 3 3 3-4 5 6"/>'),
    undo: svg('<path d="M9 10H4V5"/><path d="M4 10a8 8 0 1 1 2.3 5.7"/>'),
    redo: svg('<path d="M15 10h5V5"/><path d="M20 10a8 8 0 1 0-2.3 5.7"/>'),
    clear: svg('<path d="M6 5h12M12 5l-3 14M4 21h8M16 15l5 5M21 15l-5 5"/>'),
    caret: svg('<path d="m7 10 5 5 5-5"/>'),
  };
  const TEXT_COLORS = ["#0f172a", "#64748b", "#dc2626", "#ea580c", "#ca8a04", "#16a34a", "#0d9488", "#2563eb", "#7c3aed", "#db2777"];
  const HIGHLIGHTS = ["#fef08a", "#bbf7d0", "#bae6fd", "#fbcfe8", "#ddd6fe", "#fed7aa"];
  const STYLES = [
    ["paragraph", "Normal"],
    ["h1", "Heading 1"],
    ["h2", "Heading 2"],
    ["h3", "Heading 3"],
    ["blockquote", "Quote"],
    ["codeBlock", "Code"],
  ];
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const btn = (cmd, label, html, extra = "") =>
    `<button type="button" class="zm-fmt-btn" data-fmt="${cmd}" title="${esc(label)}" aria-label="${esc(label)}" ${extra}>${html}</button>`;
  const sep = '<span class="zm-fmt-sep" aria-hidden="true"></span>';

  function markup(options) {
    return (
      `<button type="button" class="zm-fmt-btn zm-fmt-style" data-fmt="styleMenu" title="Paragraph style (Ctrl+Alt+1–3)" aria-haspopup="true"><span class="zm-fmt-style-label">Normal</span>${I.caret}</button>` +
      sep +
      btn("bold", "Bold (Ctrl+B)", "<strong>B</strong>") +
      btn("italic", "Italic (Ctrl+I)", "<em>I</em>") +
      btn("underline", "Underline (Ctrl+U)", "<u>U</u>") +
      sep +
      `<span class="zm-fmt-split">${btn("color", "Text color", '<span class="zm-fmt-a">A</span><span class="zm-fmt-swatch" data-swatch="color"></span>')}${btn("colorMenu", "Choose text color", I.caret, 'aria-haspopup="true"')}</span>` +
      `<span class="zm-fmt-split">${btn("highlight", "Highlight", '<span class="zm-fmt-ab">ab</span><span class="zm-fmt-swatch" data-swatch="highlight"></span>')}${btn("highlightMenu", "Choose highlight color", I.caret, 'aria-haspopup="true"')}</span>` +
      sep +
      btn("bullet", "Bulleted list (Ctrl+Shift+8)", I.bullet) +
      btn("ordered", "Numbered list (Ctrl+Shift+7)", I.ordered) +
      btn("task", "Checklist (Ctrl+Shift+9)", I.task) +
      sep +
      btn("linkMenu", "Link (Ctrl+K)", I.link, 'aria-haspopup="true"') +
      (options.onImage ? btn("image", "Insert picture", I.image) : "") +
      `<span class="zm-fmt-table" hidden>${sep}` +
      btn("addRow", "Add row below", "+ Row") +
      btn("addCol", "Add column right", "+ Col") +
      btn("delRow", "Delete row", "− Row") +
      btn("delCol", "Delete column", "− Col") +
      btn("delTable", "Delete table", "Delete table", 'data-danger="1"') +
      `</span>` +
      '<span class="zm-fmt-spacer"></span>' +
      btn("undo", "Undo (Ctrl+Z)", I.undo) +
      btn("redo", "Redo (Ctrl+Y)", I.redo) +
      '<button type="button" class="zm-fmt-btn" data-more title="More formatting" aria-label="More formatting" aria-expanded="false">⋯</button>' +
      '<span class="zm-fmt-more" hidden>' +
      btn("strike", "Strikethrough (Ctrl+Shift+S)", "<s>S</s>") +
      btn("clear", "Clear formatting", I.clear) +
      sep +
      btn("outdent", "Decrease indent (Shift+Tab)", I.outdent) +
      btn("indent", "Increase indent (Tab)", I.indent) +
      sep +
      btn("alignLeft", "Align left", I.left) +
      btn("alignCenter", "Center", I.center) +
      btn("alignRight", "Align right", I.right) +
      sep +
      btn("tableMenu", "Insert table", I.table, 'aria-haspopup="true"') +
      btn("hr", "Divider line", I.hr) +
      "</span>"
    );
  }

  let popover;
  function closePopover() {
    if (popover) popover.hidden = true;
  }
  function openPopover(anchor, render) {
    if (!popover) {
      popover = document.createElement("div");
      popover.className = "zm-fmt-pop";
      popover.hidden = true;
      document.body.append(popover);
      document.addEventListener("pointerdown", (event) => {
        if (!popover.hidden && !popover.contains(event.target) && !event.target.closest(".zm-fmt")) closePopover();
      });
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && !popover.hidden) closePopover();
      });
    }
    if (!popover.hidden && popover.dataset.for === anchor.dataset.fmt + anchor.closest(".zm-fmt").id) {
      closePopover();
      return;
    }
    popover.dataset.for = anchor.dataset.fmt + anchor.closest(".zm-fmt").id;
    popover.innerHTML = "";
    render(popover);
    popover.hidden = false;
    const r = anchor.getBoundingClientRect(),
      w = popover.offsetWidth || 220;
    popover.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + "px";
    popover.style.top = Math.min(innerHeight - popover.offsetHeight - 8, r.bottom + 6) + "px";
  }

  function attach(bar, options = {}) {
    bar.classList.add("zm-fmt");
    if (!bar.id) bar.id = "zmFmt" + Math.random().toString(36).slice(2, 8);
    bar.setAttribute("role", "toolbar");
    bar.innerHTML = markup(options);
    let editor = null,
      color = TEXT_COLORS[2],
      highlight = HIGHLIGHTS[0];
    const q = (cmd) => bar.querySelector(`[data-fmt="${cmd}"]`);
    bar.querySelector('[data-swatch="color"]').style.background = color;
    bar.querySelector('[data-swatch="highlight"]').style.background = highlight;

    const chain = () => editor.chain().focus();
    const listType = () => (editor.isActive("taskItem") ? "taskItem" : "listItem");
    const commands = {
      bold: () => chain().toggleBold().run(),
      italic: () => chain().toggleItalic().run(),
      underline: () => chain().toggleUnderline().run(),
      strike: () => chain().toggleStrike().run(),
      color: () => chain().setColor(color).run(),
      highlight: () => chain().toggleHighlight({ color: highlight }).run(),
      clear: () => chain().unsetAllMarks().clearNodes().run(),
      bullet: () => chain().toggleBulletList().run(),
      ordered: () => chain().toggleOrderedList().run(),
      task: () => chain().toggleTaskList().run(),
      indent: () => chain().sinkListItem(listType()).run(),
      outdent: () => chain().liftListItem(listType()).run(),
      alignLeft: () => chain().setTextAlign("left").run(),
      alignCenter: () => chain().setTextAlign("center").run(),
      alignRight: () => chain().setTextAlign("right").run(),
      hr: () => chain().setHorizontalRule().run(),
      addRow: () => chain().addRowAfter().run(),
      addCol: () => chain().addColumnAfter().run(),
      delRow: () => chain().deleteRow().run(),
      delCol: () => chain().deleteColumn().run(),
      delTable: () => chain().deleteTable().run(),
      undo: () => chain().undo().run(),
      redo: () => chain().redo().run(),
      image: () => options.onImage?.(),
    };
    const setStyle = (style) => {
      const c = chain();
      if (style === "paragraph") return c.setParagraph().run();
      if (style.startsWith("h")) return c.toggleHeading({ level: Number(style[1]) }).run();
      if (style === "blockquote") return c.toggleBlockquote().run();
      if (style === "codeBlock") return c.toggleCodeBlock().run();
    };
    const currentStyle = () => {
      if (!editor) return "paragraph";
      for (const level of [1, 2, 3]) if (editor.isActive("heading", { level })) return "h" + level;
      if (editor.isActive("codeBlock")) return "codeBlock";
      if (editor.isActive("blockquote")) return "blockquote";
      return "paragraph";
    };
    const swatches = (pop, title, list, pick, none) => {
      pop.innerHTML = `<div class="zm-fmt-pop-title">${title}</div><div class="zm-fmt-swatches"></div>`;
      const grid = pop.querySelector(".zm-fmt-swatches");
      for (const hex of list) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "zm-fmt-sw";
        // "important": themes (Retro 95) give every button a grey face with
        // !important, which would otherwise hide the swatch colour.
        b.style.setProperty("background", hex, "important");
        b.title = hex;
        b.onclick = () => {
          pick(hex);
          closePopover();
        };
        grid.append(b);
      }
      const reset = document.createElement("button");
      reset.type = "button";
      reset.className = "zm-fmt-pop-reset";
      reset.textContent = none[0];
      reset.onclick = () => {
        none[1]();
        closePopover();
      };
      pop.append(reset);
    };
    const linkForm = (anchor) =>
      openPopover(anchor, (pop) => {
        const current = editor.getAttributes("link").href || "";
        const { from, to } = editor.state.selection;
        const selected = editor.state.doc.textBetween(from, to, " ");
        pop.innerHTML =
          `<div class="zm-fmt-pop-title">${current ? "Edit link" : "Insert link"}</div>` +
          `<form class="zm-fmt-link">` +
          (selected || current ? "" : `<input name="text" placeholder="Text to show" aria-label="Link text">`) +
          `<input name="url" type="text" inputmode="url" autocomplete="url" placeholder="example.com or https://…" aria-label="Link address" value="${esc(current)}">` +
          `<div class="zm-fmt-link-actions"><button class="primary" type="submit">Apply</button>${current ? '<button type="button" class="secondary" data-unlink>Remove link</button>' : ""}</div></form>`;
        const form = pop.querySelector("form");
        setTimeout(() => form.elements.url.focus(), 0);
        form.onsubmit = (event) => {
          event.preventDefault();
          let url = form.elements.url.value.trim();
          if (!url) return;
          if (!/^(https?:|mailto:)/i.test(url)) url = "https://" + url;
          const text = form.elements.text?.value.trim();
          if (text) chain().insertContent({ type: "text", text, marks: [{ type: "link", attrs: { href: url } }] }).insertContent(" ").run();
          else if (from === to && !current) chain().insertContent({ type: "text", text: url, marks: [{ type: "link", attrs: { href: url } }] }).run();
          else chain().extendMarkRange("link").setLink({ href: url }).run();
          closePopover();
        };
        pop.querySelector("[data-unlink]")?.addEventListener("click", () => {
          chain().extendMarkRange("link").unsetLink().run();
          closePopover();
        });
      });
    const tableGrid = (anchor) =>
      openPopover(anchor, (pop) => {
        pop.innerHTML = `<div class="zm-fmt-pop-title">Insert table · <span>3 × 3</span></div><div class="zm-fmt-grid"></div>`;
        const label = pop.querySelector(".zm-fmt-pop-title span"),
          grid = pop.querySelector(".zm-fmt-grid"),
          cells = [];
        const hot = (r, c) => {
          label.textContent = c + " × " + r;
          for (const x of cells) x.el.classList.toggle("on", x.r <= r && x.c <= c);
        };
        for (let r = 1; r <= 6; r++)
          for (let c = 1; c <= 6; c++) {
            const el = document.createElement("button");
            el.type = "button";
            el.className = "zm-fmt-cell";
            el.setAttribute("aria-label", c + " columns × " + r + " rows");
            el.onmouseenter = el.onfocus = () => hot(r, c);
            el.onclick = () => {
              chain().insertTable({ rows: r, cols: c, withHeaderRow: true }).run();
              closePopover();
            };
            grid.append(el);
            cells.push({ el, r, c });
          }
        hot(3, 3);
      });
    const menus = {
      styleMenu: (anchor) =>
        openPopover(anchor, (pop) => {
          const now = currentStyle();
          pop.innerHTML = '<div class="zm-fmt-pop-title">Paragraph style</div>';
          for (const [style, label] of STYLES) {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "zm-fmt-style-item zm-fmt-style-" + style + (style === now ? " on" : "");
            b.textContent = label;
            b.onclick = () => {
              setStyle(style);
              closePopover();
            };
            pop.append(b);
          }
        }),
      colorMenu: (anchor) =>
        openPopover(anchor, (pop) =>
          swatches(pop, "Text color", TEXT_COLORS, (hex) => {
            color = hex;
            bar.querySelector('[data-swatch="color"]').style.background = hex;
            chain().setColor(hex).run();
          }, ["Automatic", () => chain().unsetColor().run()]),
        ),
      highlightMenu: (anchor) =>
        openPopover(anchor, (pop) =>
          swatches(pop, "Highlight", HIGHLIGHTS, (hex) => {
            highlight = hex;
            bar.querySelector('[data-swatch="highlight"]').style.background = hex;
            chain().setHighlight({ color: hex }).run();
          }, ["No highlight", () => chain().unsetHighlight().run()]),
        ),
      linkMenu: linkForm,
      tableMenu: tableGrid,
    };

    // Keep the editor's selection: toolbar clicks must not steal focus.
    bar.addEventListener("mousedown", (event) => {
      if (event.target.closest("button")) event.preventDefault();
    });
    bar.addEventListener("click", (event) => {
      const more = event.target.closest("[data-more]");
      if (more) {
        const extra = bar.querySelector(".zm-fmt-more");
        extra.hidden = !extra.hidden;
        more.classList.toggle("is-active", !extra.hidden);
        more.setAttribute("aria-expanded", String(!extra.hidden));
        if (!extra.hidden) extra.scrollIntoView({ block: "nearest", inline: "end" });
        return;
      }
      const b = event.target.closest("[data-fmt]");
      if (!b || !editor?.isEditable || b.disabled) return;
      const cmd = b.dataset.fmt;
      if (menus[cmd]) menus[cmd](b);
      else {
        closePopover();
        commands[cmd]?.();
      }
      update();
    });

    const ACTIVE = {
      bold: () => editor.isActive("bold"),
      italic: () => editor.isActive("italic"),
      underline: () => editor.isActive("underline"),
      strike: () => editor.isActive("strike"),
      bullet: () => editor.isActive("bulletList"),
      ordered: () => editor.isActive("orderedList"),
      task: () => editor.isActive("taskList"),
      alignCenter: () => editor.isActive({ textAlign: "center" }),
      alignRight: () => editor.isActive({ textAlign: "right" }),
      linkMenu: () => editor.isActive("link"),
    };
    const CAN = {
      undo: () => editor.can().undo(),
      redo: () => editor.can().redo(),
      indent: () => editor.can().sinkListItem(listType()),
      outdent: () => editor.can().liftListItem(listType()),
    };
    let frame = 0;
    function update() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const editable = !!editor?.isEditable;
        bar.classList.toggle("is-disabled", !editable);
        for (const b of bar.querySelectorAll("[data-fmt]")) {
          const cmd = b.dataset.fmt;
          let on = false, can = editable;
          try {
            if (editable && ACTIVE[cmd]) on = ACTIVE[cmd]();
            if (editable && CAN[cmd]) can = CAN[cmd]();
          } catch {}
          b.classList.toggle("is-active", on);
          b.setAttribute("aria-pressed", String(on));
          b.disabled = !can && cmd !== "image";
          if (cmd === "image") b.disabled = !editable;
        }
        const label = bar.querySelector(".zm-fmt-style-label");
        if (label) label.textContent = STYLES.find(([s]) => s === currentStyle())[1];
        const inTable = editable && editor.isActive("table");
        bar.querySelector(".zm-fmt-table").hidden = !inTable;
      });
    }
    const onKey = (event) => {
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        linkForm(q("linkMenu"));
      }
    };
    let detach = () => {};
    function bind(next) {
      detach();
      editor = next;
      if (!editor) return update();
      const handler = () => update();
      editor.on("transaction", handler);
      editor.on("selectionUpdate", handler);
      editor.on("focus", handler);
      const dom = editor.view.dom;
      dom.addEventListener("keydown", onKey);
      detach = () => {
        editor?.off("transaction", handler);
        editor?.off("selectionUpdate", handler);
        editor?.off("focus", handler);
        dom.removeEventListener("keydown", onKey);
      };
      update();
    }
    return { bind, update, run: (cmd) => commands[cmd]?.() };
  }

  // Pasted or dropped pictures go through the editor's own image handler
  // (stored as a photo, not as an inline data URL). Capture phase, so the
  // editor never inserts the raw image itself.
  function acceptImages(el, onFile) {
    const images = (list) => [...(list || [])].filter((f) => f.type?.startsWith("image/"));
    const take = (event, files) => {
      if (!files.length) return;
      event.preventDefault();
      event.stopPropagation();
      files.reduce((p, f) => p.then(() => onFile(f)), Promise.resolve());
    };
    el.addEventListener("paste", (e) => take(e, images(e.clipboardData?.files)), true);
    el.addEventListener("drop", (e) => take(e, images(e.dataTransfer?.files)), true);
  }
  window.ZMinutesToolbar = { attach, closePopover, acceptImages };
})();
