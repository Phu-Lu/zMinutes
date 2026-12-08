/* Retro 95 theme icons: original 16×16 pixel drawings made for zMinutes.
   Each icon is a grid of palette letters; "." is transparent. Rows are
   turned into crisp <rect> runs once, the first time an icon is asked for. */
(() => {
  const palette = {
    K: "#000000", W: "#ffffff", G: "#808080", S: "#c0c0c0", N: "#000080",
    T: "#008080", Y: "#ffff00", O: "#808000", R: "#c00000", E: "#008000",
  };
  const art = {
    home: [
      "", ".......KK.......", "......KRRK......", ".....KRRRRK.....", "....KRRRRRRK....",
      "...KRRRRRRRRK...", "..KKKKKKKKKKKK..", "...KWWWWWWWWK...", "...KWNNWWOOWK...",
      "...KWNNWWOOWK...", "...KWWWWWOOWK...", "...KWWWWWOOWK...", "...KWWWWWOYWK...",
      "...KWWWWWOOWK...", "..KKKKKKKKKKKK..",
    ],
    overview: [
      "", ".KKKKKK..KKKKKK.", ".KNNNNK..KNNNNK.", ".KWWWWK..KWWWWK.", ".KWWWWK..KWWWWK.",
      ".KWWWWK..KWWWWK.", ".KKKKKK..KKKKKK.", "", "", ".KKKKKK..KKKKKK.", ".KNNNNK..KNNNNK.",
      ".KWWWWK..KWWWWK.", ".KWWWWK..KWWWWK.", ".KWWWWK..KWWWWK.", ".KKKKKK..KKKKKK.",
    ],
    meetings: [
      "", "..KKKKKKKK......", "..KWWWWWWKK.....", "..KWWWWWWKWK....", "..KWWWWWWKKKK...",
      "..KWGGGGGWWWK...", "..KWWWWWWWWWK...", "..KWGGGGGGGWK...", "..KWWWWWWWWWK...",
      "..KWGGGGGGGWK...", "..KWWWWWWWWWK...", "..KWGGGGGWWWK...", "..KWWWWWWWWWK...",
      "..KWWWWWWWWWK...", "..KKKKKKKKKKK...",
    ],
    notebook: [
      "", "....KKKKKKKKKK..", "..GGKNNNNNNNNK..", "....KNNNNNNNNK..", "....KNWWWWWWNK..",
      "..GGKNWGGGGWNK..", "....KNWWWWWWNK..", "....KNNNNNNNNK..", "..GGKNNNNNNNNK..",
      "....KNNNNNNNNK..", "....KNNNNNNNNK..", "..GGKNNNNNNNNK..", "....KNNNNNNNNK..",
      "....KNNNNNNNNK..", "....KKKKKKKKKK..",
    ],
    calendar: [
      "", "....K......K....", ".KKKKKKKKKKKKKK.", ".KRRRRRRRRRRRRK.", ".KRRRRRRRRRRRRK.",
      ".KKKKKKKKKKKKKK.", ".KWWWWWWWWWWWWK.", ".KWGWWGWWGWWGWK.", ".KWWWWWWWWWWWWK.",
      ".KWGWWGWWGWWRWK.", ".KWWWWWWWWWWWWK.", ".KWGWWGWWGWWGWK.", ".KWWWWWWWWWWWWK.",
      ".KKKKKKKKKKKKKK.",
    ],
    tasks: [
      "", "..............E.", ".............EE.", ".KKKKKKKKKK.EE..", ".KWWWWWWWWKEE...",
      ".KWWWWWWWEEE....", ".KWWWWWWEEK.....", ".KWEWWWEEWK.....", ".KWEEWEEWWK.....",
      ".KWWEEEWWWK.....", ".KWWWEWWWWK.....", ".KWWWWWWWWK.....", ".KKKKKKKKKK.....",
    ],
    field: [
      "", "", "", ".....KKKK.......", ".KKKKGGGGKKKKK..", ".KSSSSSSSSSSSK..",
      ".KSSSKKKKSSRSK..", ".KSSKNNNNKSSSK..", ".KSKNNTTNNKSSK..", ".KSKNTWTNNKSSK..",
      ".KSKNNTTNNKSSK..", ".KSSKNNNNKSSSK..", ".KSSSKKKKSSSSK..", ".KKKKKKKKKKKKK..",
    ],
    files: [
      "", ".....KKKKKKK....", ".....KWWWWWK....", "..KKKKKKKWWK....", "..KWWWWWKWWK....",
      "..KWGGGWKWWK....", "..KWWWWWKWWK....", "..KWGGGWKWWK....", "..KWWWWWKWWK....",
      "..KWGGGWKKKK....", "..KWWWWWK.......", "..KWGGWWK.......", "..KWWWWWK.......",
      "..KKKKKKK.......",
    ],
    folder: [
      "", "", "", ".KKKKK..........", "KYYYYYK.........", "KYYYYYYKKKKKKKK.",
      "KYYYYYYYYYYYYYK.", "KYYYYYYYYYYYYYK.", "KYYYYYYYYYYYYYK.", "KYYYYYYYYYYYYYK.",
      "KYYYYYYYYYYYYYK.", "KYYYYYYYYYYYYYK.", "KOOOOOOOOOOOOOK.", "KKKKKKKKKKKKKKK.",
    ],
    settings: [
      "", "......KKK.......", "...KK.KSK.KK....", "..KSSKKSKKSSK...", "...KSSSSSSSK....",
      "..KSSSKKKSSSK...", ".KKSSKGGGKSSKK..", ".KSSSKG.GKSSSK..", ".KKSSKGGGKSSKK..",
      "..KSSSKKKSSSK...", "...KSSSSSSSK....", "..KSSKKSKKSSK...", "...KK.KSK.KK....",
      "......KKK.......",
    ],
    plus: [
      "", "", "", ".......KK.......", ".......KK.......", ".......KK.......", ".......KK.......",
      "...KKKKKKKKKK...", "...KKKKKKKKKK...", ".......KK.......", ".......KK.......",
      ".......KK.......", ".......KK.......",
    ],
    menu: [
      "", "", "", "..KKKKKKKKKKKK..", "..KKKKKKKKKKKK..", "", "", "..KKKKKKKKKKKK..",
      "..KKKKKKKKKKKK..", "", "", "..KKKKKKKKKKKK..", "..KKKKKKKKKKKK..",
    ],
    close: [
      "", "", "", "...KK......KK...", "....KK....KK....", ".....KK..KK.....", "......KKKK......",
      ".......KK.......", "......KKKK......", ".....KK..KK.....", "....KK....KK....",
      "...KK......KK...",
    ],
    back: [
      "", "", "", "....K...........", "...KK...........", "..KKKKKKKKKKKK..", ".KKKKKKKKKKKKK..",
      "..KKKKKKKKKKKK..", "...KK...........", "....K...........",
    ],
    more: ["", "", "", "", "", "", "", "..KK...KK...KK..", "..KK...KK...KK.."],
    sync: [
      "", "", "..........N.....", "..........NN....", "...NNNNNNNNNN...", "..NN......NN....",
      "..N.......N.....", "..N.............", ".............N..", ".....N.......N..",
      "....NN......NN..", "...NNNNNNNNNN...", "....NN..........", ".....N..........",
    ],
    install: [
      "", "......NNNN......", "......NNNN......", "......NNNN......", "......NNNN......",
      "......NNNN......", "......NNNN......", "...NNNNNNNNNN...", "....NNNNNNNN....",
      ".....NNNNNN.....", "......NNNN......", ".......NN.......", "K..............K",
      "K..............K", "KKKKKKKKKKKKKKKK",
    ],
    import: [
      "", ".......NN.......", "......NNNN......", ".....NNNNNN.....", "....NNNNNNNN....",
      "...NNNNNNNNNN...", "......NNNN......", "......NNNN......", "......NNNN......",
      "......NNNN......", "......NNNN......", "......NNNN......", "K..............K",
      "K..............K", "KKKKKKKKKKKKKKKK",
    ],
    restore: [
      "", ".....KKKKK......", "...KKWWWWWKK....", "..KWWWWRWWWWK...", ".KWWWWWRWWWWWK..",
      ".KWWWWWRWWWWWK..", "KWWWWWWRWWWWWWK.", "KWWWWWWRRRRWWWK.", "KWWWWWWWWWWWWWK.",
      "KWWWWWWWWWWWWWK.", ".KWWWWWWWWWWWK..", ".KWWWWWWWWWWWK..", "..KWWWWWWWWWK...",
      "...KKWWWWWKK....", ".....KKKKK......",
    ],
    chevron: [
      "", "", "", "", "", "...KK......KK...", "....KK....KK....", ".....KK..KK.....",
      "......KKKK......", ".......KK.......",
    ],
    search: [
      "", "....KKKK........", "..KKWWWWKK......", ".KWWTWWWWWK.....", ".KWTWWWWWWK.....", "KWWTWWWWWWWK....",
      "KWWWWWWWWWWK....", "KWWWWWWWWWWK....", "KWWWWWWWWWWK....", ".KWWWWWWWWK.....", ".KWWWWWWWWKO....",
      "..KKWWWWKKOOO...", "....KKKK..OOOO..", "...........OOOO.", "............OOO.",
    ],
    sidebar: [
      "", "", ".KKKKKKKKKKKKKK.", ".KNNNNNNNNNNNNK.", ".KKKKKKKKKKKKKK.", ".KSSSKWWWWWWWWK.",
      ".KSSSKWWWWWWWWK.", ".KSSSKWWWWWWWWK.", ".KSSSKWWWWWWWWK.", ".KSSSKWWWWWWWWK.",
      ".KSSSKWWWWWWWWK.", ".KSSSKWWWWWWWWK.", ".KSSSKWWWWWWWWK.", ".KKKKKKKKKKKKKK.",
    ],
  };
  const cache = {};
  const draw = (rows) => {
    let rects = "";
    rows.forEach((row, y) => {
      for (let x = 0; x < 16; ) {
        const key = row[x];
        if (!key || key === ".") { x++; continue; }
        let end = x;
        while (row[end + 1] === key && end < 15) end++;
        rects += `<rect x="${x}" y="${y}" width="${end - x + 1}" height="1" fill="${palette[key] || "#000"}"/>`;
        x = end + 1;
      }
    });
    return rects;
  };
  window.ZMRetroIcons = {
    has: (name) => Object.prototype.hasOwnProperty.call(art, name),
    svg(name) {
      if (!this.has(name)) return "";
      cache[name] ||= `<svg class="ui-icon pixel-icon" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${draw(art[name])}</svg>`;
      return cache[name];
    },
  };
})();
