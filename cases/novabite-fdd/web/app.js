(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const workbooks = {
    original: { data: window.NOVABITE_WORKBOOK, file: "../NovaBite_FDD.xlsx", firstSheet: "06_Closing", firstCell: "D23" },
    scenario: { data: window.NOVABITE_SCENARIO_WORKBOOK, file: "../NovaBite_Cutoff_Scenario.xlsx", firstSheet: "Cutoff scenario", firstCell: "D23" },
  };
  const model = window.NOVABITE_MODEL;
  const excelDisplay = window.NOVABITE_DISPLAY;
  const walkthroughs = Object.freeze({
    adjustment: { preset: 'both', book: 'scenario', sheet: 'Cutoff scenario', cell: 'D23' },
    hold: { preset: 'missing', book: 'original', sheet: '01_Tracker', cell: 'E12' },
  });
  let activeWalkthrough = null;
  let viewedSearch = location.search;
  const state = { language: 'en', book: 'original', sheet: '06_Closing', address: 'D23', rowPage: 0, citationBlocksDownload: false };
  let sheets = new Map();
  const PAGE_SIZE = 38;
  // Source row boundaries for the three data tables in the original 02_TB_GL snapshot.
  const ledgerSections = [
    { title: 'B5', header: 8, first: 9, last: 29, check: ['C8', 'Account name'] },
    { title: 'B34', header: 36, first: 37, last: 57, check: ['C36', 'Account name'] },
    { title: 'B72', header: 75, first: 76, last: 379, check: ['B75', 'Journal ID'] },
  ];

  function tr(en, vi) { return state.language === 'vi' ? vi : en; }
  const number = (value, signed = false) => {
    if (value === null || value === undefined) return '—';
    const abs = new Intl.NumberFormat(tr('en-US', 'vi-VN')).format(Math.abs(value));
    return value < 0 ? '−' + abs : (value > 0 && signed ? '+' : '') + abs;
  };

  const translated = Array.from(document.querySelectorAll('[data-vi]'), node => [node, node.textContent, node.dataset.vi]);
  document.querySelector('.lang-group').addEventListener('click', ({target}) => {
    if (!['lang-vi', 'lang-en'].includes(target.id)) return;
    state.language = target.id.substring(5);
    document.documentElement.lang = state.language;
    for (const [node, en, vi] of translated) node.textContent = tr(en, vi);
    $('lang-vi').setAttribute('aria-pressed', state.language === 'vi');
    $('lang-en').setAttribute('aria-pressed', state.language === 'en');
    renderScenario();
    renderWorkbookSource();
    renderBook();
  });

  const inputs = { includeB: $('include-b'), grniBInBase: $('grni-b'), receiptsSupported: $('receipts') };
  function scenarioState() { return Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.checked])); }
  function isSavedScenario(current) {
    return Boolean(model) && Object.entries(model.PRESETS.both).every(([key, val]) => current[key] === val);
  }

  function renderScenarioTrace(current, open) {
    $('trace-modeled').hidden = open;
    $('trace-hold').hidden = !open;
    $('trace-context').textContent = open
      ? tr('Check the Excel receipt rule and original RQ-05. The companion still displays its saved defaults, not these withheld results.', 'Kiểm tra quy tắc chứng từ trong Excel và yêu cầu RQ-05 gốc. Tệp mô phỏng vẫn hiển thị giá trị mặc định đã lưu, không phải kết quả đang bị giữ lại.')
      : isSavedScenario(current)
        ? tr('These links show companion formulas and saved defaults. The viewer does not recalculate Excel.', 'Các liên kết mở công thức và giá trị mặc định đã lưu trong tệp mô phỏng. Bản xem không tính lại Excel.')
        : tr('Your what-if differs from the saved Excel defaults. The formulas are relevant, but the saved numbers do not reflect your changes.', 'Giả định bạn chọn khác mặc định của Excel. Công thức vẫn dùng để đối chiếu, nhưng số đã lưu không phản ánh các thay đổi của bạn.');
  }

  function renderScenario() {
    if (!model) {
      for (const input of Object.values(inputs)) input.disabled = true;
      for (const button of document.querySelectorAll('[data-preset]')) button.disabled = true;
      $('gate-status').textContent = tr('SIMULATOR UNAVAILABLE', 'KHÔNG CHẠY ĐƯỢC MÔ PHỎNG');
      $('scenario-note').textContent = tr('The simulator did not load. No what-if amounts were calculated.', 'Không tải được mô phỏng nên chưa tính các khoản tiền.');
      $('trace-context').textContent = tr('The downloadable workbook retains its saved values. They are not the result of this what-if.', 'Excel tải về giữ nguyên giá trị đã lưu. Đó không phải kết quả của tình huống đang xem.');
      return;
    }
    const current = scenarioState();
    const scenario = model.calculate(current);
    const open = scenario.status === 'OPEN';
    inputs.grniBInBase.disabled = !current.includeB;
    document.querySelectorAll('[data-preset]').forEach(button => {
      const preset = model.PRESETS[button.dataset.preset];
      button.setAttribute('aria-pressed', Object.keys(preset).every(key =>
        key === 'grniBInBase' && !current.includeB && !preset.includeB || preset[key] === current[key]
      ));
    });
    $('gate-status').dataset.open = String(open);
    $('gate-status').textContent = open ? tr('OPEN · PAYABLE WITHHELD', 'THIẾU CHỨNG TỪ · CHƯA HIỂN THỊ KHOẢN TRẢ') : tr('TRAINING ONLY', 'CHỈ GIẢ LẬP');
    $('payable').textContent = number(scenario.buyerPayable);
    $('settlement').textContent = number(scenario.trueUp, true);
    $('nwc').textContent = number(scenario.nwcDelta, true);
    const keys = [['stock-a', 'grni-a', 'net-a'], ['stock-b', 'new-grni-b', 'net-b']];
    keys.forEach((group, idx) => {
      const row = scenario.rows && scenario.rows[idx];
      [row?.inventory, row?.incrementalGRNI, row?.nwc].forEach((value, k) => {
        $(group[k]).textContent = number(value, true);
      });
    });
    const note = $('scenario-note');
    note.dataset.open = String(open);
    if (open) note.textContent = tr('Missing goods receipt: the scenario withholds payable, true-up and NWC. RQ-05 stays open.', 'Thiếu chứng từ nhận hàng: không hiển thị khoản thanh toán, điều chỉnh và NWC mô phỏng. RQ-05 vẫn mở.');
    else if (!current.includeB) note.textContent = tr('PO A only: +100 inventory is offset by +100 new GRNI. RQ-05 stays open.', 'Chỉ PO A: +100 tồn kho bù trừ +100 GRNI tăng thêm. RQ-05 vẫn mở.');
    else if (!current.grniBInBase) note.textContent = tr('What-if: both GRNI balances are new, offsetting all 150 of restored inventory. RQ-05 stays open.', 'Giả định: cả hai khoản GRNI đều tăng thêm, bù trừ 150 tồn kho được ghi nhận lại. RQ-05 vẫn mở.');
    else note.textContent = tr('Reference: PO A nets to zero; PO B adds 50 to NWC. RQ-05 remains open in the original case.', 'Tham chiếu: PO A bù trừ, PO B làm tăng NWC 50. RQ-05 của hồ sơ gốc vẫn mở.');
    renderScenarioTrace(current, open);
    if (state.book === 'scenario') renderWorkbookSource();
    renderWalkthroughContext(current);
  }

  function renderWalkthroughContext(current = scenarioState()) {
    const ribbon = $('proof-current');
    ribbon.hidden = !activeWalkthrough || !model;
    if (ribbon.hidden) return;
    const isAdjustment = activeWalkthrough === 'adjustment';
    const selected = model.PRESETS[walkthroughs[activeWalkthrough].preset];
    // Freeform simulator inputs can still be changed after opening a route.
    if (!Object.keys(selected).every(key => current[key] === selected[key])) {
      $('proof-context').textContent = tr('You changed the what-if inputs after opening the proof path. Archived Excel values did not change.', 'Bạn đã thay đổi đầu vào mô phỏng sau khi mở luồng kiểm tra. Các giá trị lưu trong Excel không đổi.');
      return;
    }
    $('proof-context').textContent = isAdjustment
      ? tr('Adjustment review: supported synthetic case. The +VND 50m is modeled only; RQ-05 remains open.', 'Kiểm tra điều chỉnh: chứng từ giả lập đầy đủ. Khoản tăng 50 triệu VND chỉ là mô phỏng; RQ-05 vẫn mở.')
      : tr('Hold review: missing-receipt what-if. The archived tracker records RQ-05 as OPEN.', 'Kiểm tra giữ phê duyệt: tình huống thiếu chứng từ nhận hàng. Hồ sơ Excel ghi RQ-05 chưa đóng.');
  }

  function applyScenario(next) {
    for (const [key, input] of Object.entries(inputs)) input.checked = next[key];
    renderScenario();
  }
  function applyPreset(preset) {
    if (model) applyScenario(model.PRESETS[preset]);
    else renderScenario();
  }

  // Keep what-if controls local to the browser history entry; shared links still run the named preset.
  function rememberScenario() {
    history.replaceState({ ...history.state, novaBiteScenarioInputs: scenarioState() }, '');
  }
  function restoreScenario(historyState) {
    const saved = historyState?.novaBiteScenarioInputs;
    return saved && Object.keys(inputs).every(key => Object.hasOwn(saved, key) && typeof saved[key] === 'boolean')
      ? saved : null;
  }

  $('settings').addEventListener('submit', event => event.preventDefault());
  Object.values(inputs).forEach(input => input.addEventListener('change', () => {
    renderScenario();
    rememberScenario();
  }));
  $('presets').addEventListener('click', event => {
    const button = event.target.closest('[data-preset]');
    if (!button) return;
    applyPreset(button.dataset.preset);
    rememberScenario();
  });

  function columnIndex(label) {
    return [...label].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
  }
  function columnName(index) {
    let out = '';
    for (let i = index; i > 0; i = Math.floor((i - 1) / 26)) out = String.fromCharCode(65 + ((i - 1) % 26)) + out;
    return out;
  }
  function coordinates(address) {
    const [, col, row] = /^([A-Z]+)([0-9]+)$/.exec(address);
    return [columnIndex(col), Number(row)];
  }
  function bookFormats() {
    const metadata = window.NOVABITE_FORMATS?.[state.book];
    return metadata && metadata.sha256 === workbooks[state.book]?.data?.sha256 ? metadata : null;
  }
  function cellDisplay(sheet, address, value) {
    const metadata = bookFormats();
    const formats = metadata?.sheets?.[sheet];
    const code = metadata?.formats?.[formats?.numbers?.[address]] ?? 'General';
    const raw = excelDisplay?.raw(value) ?? (value == null ? '' : String(value));
    const valueText = excelDisplay?.display(value, code, {
      locale: tr('en-US', 'vi-VN'), date1904: metadata?.date1904
    }) ?? raw;
    return {
      code: metadata && excelDisplay ? code : tr('Unavailable', 'Không có dữ liệu'),
      raw, valueText, control: excelDisplay ? formats?.controls?.[address] : null,
    };
  }

  function renderWorkbookSource() {
    const current = workbooks[state.book];
    const data = current?.data;
    const download = $('workbook-download');
    download.hidden = !current || state.citationBlocksDownload;
    if (download.hidden) download.removeAttribute('href');
    else download.href = current.file;
    $('workbook-route-alert').hidden = Boolean(current);
    if (!current) {
      $('original-amount-units').hidden = true;
      for (const id of ['sheet-count', 'formula-count', 'source-hash', 'source-revision']) $(id).textContent = '—';
      $('workbook-mode').textContent = '';
      return;
    }
    $('original-amount-units').hidden = state.book !== 'original';
    $('sheet-count').textContent = data?.sheetCount ?? '—';
    $('formula-count').textContent = data?.formulaCount ?? '—';
    $('source-hash').textContent = data?.sha256 ?? '—';
    $('source-revision').textContent = tr('Source: draft PR #2 at ', 'Nguồn: PR nháp #2, phiên bản ') + (data?.draftHead?.slice(0, 7) ?? '—') + '.';
    $('workbook-mode').textContent = state.book === 'scenario'
      ? isSavedScenario(scenarioState())
        ? tr('Saved scenario defaults in VND million. The web simulation above does not change these cells.', 'Giá trị mặc định đã lưu, đơn vị triệu VND. Mô phỏng trên web không thay đổi các ô này.')
        : tr('Saved scenario defaults in VND million. These values do not reflect your current what-if inputs or missing-evidence hold.', 'Giá trị mặc định đã lưu, đơn vị triệu VND. Các giá trị này không phản ánh giả định hiện tại hoặc việc giữ kết quả vì thiếu chứng từ.')
      : tr('In the original workbook, “Final signed cash payment” and “Buyer final” mean a modeled amount under signed terms. RQ-05 is open; neither label authorizes payment or establishes a binding settlement.', 'Trong Excel gốc, “Final signed cash payment” và “Buyer final” chỉ là khoản trả theo mô hình dựa trên điều khoản đã ký. RQ-05 vẫn mở; các nhãn này không phải phê duyệt hoặc xác nhận khoản thanh toán cuối cùng.');
  }

  function loadWorkbook(id, citation = null) {
    if (id !== null && !Object.hasOwn(workbooks, id)) return;
    const current = workbooks[id];
    state.book = id;
    state.sheet = current?.firstSheet ?? '';
    state.address = current?.firstCell ?? '';
    state.rowPage = 0;
    $('sheet-select').replaceChildren();
    $('jump-warning').textContent = '';
    document.querySelectorAll('.workbook-shortcuts [data-book]').forEach(button => { button.hidden = button.dataset.book !== id; });
    const available = Array.isArray(current?.data?.sheets) && current.data.sheets.length > 0;
    const citedSheet = citation && available && current.data.sheets.find(sheet => sheet.name === citation.sheet);
    const citationMatches = Boolean(citedSheet && citation.unique && citation.workbook === id && /^[a-f0-9]{64}$/.test(citation.snapshot) &&
      citation.snapshot === current.data.sha256 && Object.hasOwn(citedSheet.cells, citation.cell));
    state.citationBlocksDownload = Boolean(citation && !citationMatches);
    $('workbook-select').value = state.citationBlocksDownload ? '' : (id ?? '');
    renderWorkbookSource();
    $('citation-context').hidden = !citationMatches;
    $('citation-alert').hidden = !current || !citation || citationMatches;
    if (!available || (citation && !citationMatches)) {
      sheets = new Map();
      $('workbook-grid').tHead?.replaceChildren();
      $('workbook-grid').tBodies[0]?.replaceChildren();
      $('ledger-context').hidden = true;
      $('rq05-evidence').hidden = true;
      renderSavedCellLink(null, '');
      $('cell-address').value = '';
      $('selected-cell').textContent = '—';
      $('selected-value').textContent = '—';
      $('selected-format').textContent = '—';
      $('selected-raw').textContent = '—';
      $('native-input-note').hidden = true;
      $('selected-formula').textContent = '';
      if (current && !available && !citation) $('jump-warning').textContent = tr('The snapshot did not load. The selected XLSX is still available for download.', 'Không mở được bản xem. Bạn vẫn có thể tải tệp XLSX đã chọn.');
      $('page-status').textContent = '';
      $('prev').disabled = $('next-page').disabled = true;
      return;
    }
    sheets = new Map(current.data.sheets.map(sheet => {
      let width = 1;
      let height = 1;
      for (const key in sheet.cells) {
        const [col, row] = coordinates(key);
        width = Math.max(width, col);
        height = Math.max(height, row);
      }
      const option = document.createElement('option');
      option.value = option.textContent = sheet.name;
      $('sheet-select').append(option);
      return [sheet.name, { ...sheet, width, height }];
    }));
    const scroll = document.querySelector('.sheet-scroll');
    scroll.scrollTop = scroll.scrollLeft = 0;
    renderBook();
  }

  function renderSavedCellLink(cell, address) {
    const snapshot = workbooks[state.book]?.data?.sha256;
    const link = $('saved-cell-link');
    const canCite = Boolean(cell && /^[a-f0-9]{64}$/.test(snapshot));
    $('saved-cell-link-row').hidden = !canCite;
    link.href = canCite
      ? '?' + new URLSearchParams({workbook: state.book, sheet: state.sheet, cell: address, snapshot}) + '#workbook'
      : '#workbook';
  }

  function renderRQ05Evidence(sheet, address) {
    const visible = state.book === 'original' && sheet.name === '01_Tracker' &&
      coordinates(address)[1] === 12 && sheet.cells.B12?.[0] === 'RQ-05' &&
      typeof sheet.cells.D12?.[0] === 'string' && typeof sheet.cells.H12?.[0] === 'string';
    $('rq05-evidence').hidden = !visible;
    if (!visible) return;
    $('rq05-request-text').textContent = sheet.cells.D12[0];
    $('rq05-gate-text').textContent = sheet.cells.H12[0];
    $('rq05-owner-text').textContent = sheet.cells.F12?.[0] ?? '—';
  }

  function inspect(address) {
    const sheet = sheets.get(state.sheet);
    const cell = sheet.cells[address];
    renderSavedCellLink(cell, address);
    renderRQ05Evidence(sheet, address);
    state.address = address;
    $('cell-address').value = address;
    $('selected-cell').textContent = state.sheet + '!' + address;
    const display = cellDisplay(state.sheet, address, cell?.[0]);
    const blank = tr('Blank', 'Ô trống');
    $('selected-value').textContent = display.valueText || blank;
    $('selected-format').textContent = display.code;
    $('selected-raw').textContent = display.raw || blank;
    const inputNote = $('native-input-note');
    inputNote.hidden = !display.control;
    if (display.control) {
      inputNote.textContent = display.control.label + ': ' + display.control.choices.join(' / ') + '. ' +
        tr('Editable in downloaded Excel only.', 'Chỉ chỉnh sửa được trong Excel tải về.');
    }
    $('selected-formula').textContent = cell?.[1] ?? (
      cell ? tr('Stored input or label · no formula', 'Giá trị nhập hoặc nhãn · không có công thức')
        : tr('Empty cell in the XLSX snapshot', 'Ô trống trong bản xem XLSX')
    );
    $('workbook-grid').querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
    $('workbook-grid').querySelector('[data-address="' + address + '"]')?.setAttribute('aria-pressed', 'true');
  }

  function savedHeader(sheet, col, sourceRow) {
    if (!sourceRow) return '';
    const address = col + sourceRow;
    const stored = sheet.cells[address];
    return stored ? cellDisplay(sheet.name, address, stored[0]).valueText : '';
  }

  function renderLedgerContext(sheet, start, stop) {
    const note = $('ledger-context');
    const list = $('ledger-sections');
    list.replaceChildren();
    const sections = sheet.name === '02_TB_GL' && state.book === 'original'
      ? ledgerSections
        .filter(({first, last, check}) => first <= stop && last >= start && sheet.cells[check[0]]?.[0] === check[1])
        .map(section => ({ ...section, from: Math.max(start, section.first), to: Math.min(stop, section.last) }))
      : [];
    note.hidden = sections.length === 0;
    const full = sections.length === 1 && sections[0].from === start && sections[0].to === stop ? sections[0].header : null;
    for (const section of sections) {
      const item = document.createElement('li');
      const title = document.createElement('strong');
      title.textContent = sheet.cells[section.title]?.[0] ?? sheet.name;
      const scope = document.createElement('span');
      scope.textContent = tr(' · Data rows ', ' · Dòng dữ liệu ') + section.from + '–' + section.to +
        tr(' shown · Excel header row ', ' đang hiển thị · Tiêu đề Excel ở dòng ') + section.header;
      item.append(title, scope);
      // If multiple schemas share a page, offer a legend for any hidden source header, never a universal column label.
      if (!full && section.header < start) {
        const detail = document.createElement('details');
        const summary = document.createElement('summary');
        summary.textContent = tr('Show source column labels', 'Xem nhãn cột gốc');
        const legend = document.createElement('p');
        const entries = [];
        for (let i = 1; i <= sheet.width; i++) {
          const col = columnName(i);
          const label = savedHeader(sheet, col, section.header);
          if (label) entries.push(col + ': ' + label);
        }
        legend.textContent = entries.join(' · ');
        detail.append(summary, legend);
        item.append(detail);
      }
      list.append(item);
    }
    return full;
  }

  function renderBook() {
    const sheet = sheets.get(state.sheet);
    if (!sheet) return;
    const grid = $('workbook-grid');
    $('sheet-select').value = state.sheet;
    const start = state.rowPage * PAGE_SIZE + 1;
    const stop = Math.min(start + PAGE_SIZE - 1, sheet.height);
    const sourceHeader = renderLedgerContext(sheet, start, stop);
    const head = grid.createTHead();
    head.replaceChildren();
    const labels = head.insertRow();
    const corner = document.createElement('th');
    corner.scope = 'col'; corner.textContent = '#'; labels.append(corner);
    for (let c = 1; c <= sheet.width; c++) {
      const label = document.createElement('th');
      const col = columnName(c);
      label.scope = 'col'; label.textContent = col;
      const storedLabel = savedHeader(sheet, col, sourceHeader);
      if (storedLabel) {
        const sourceLabel = document.createElement('span');
        sourceLabel.className = 'source-column-label';
        sourceLabel.textContent = storedLabel;
        label.append(sourceLabel);
      }
      labels.append(label);
    }
    const body = grid.tBodies[0] ?? grid.createTBody();
    body.replaceChildren();
    for (let r = start; r <= stop; r++) {
      const row = body.insertRow();
      const label = document.createElement('th');
      label.scope = 'row'; label.textContent = r; row.append(label);
      for (let c = 1; c <= sheet.width; c++) {
        const address = columnName(c) + r;
        const cell = sheet.cells[address];
        const td = row.insertCell();
        if (!cell) continue;
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.address = address;
        button.dataset.calculated = Boolean(cell[1]);
        const display = cellDisplay(state.sheet, address, cell[0]);
        button.textContent = display.valueText;
        if (typeof cell[0] === 'number') button.dataset.numeric = 'true';
        if (display.control) button.dataset.excelInput = 'true';
        button.setAttribute('aria-label', address + ': ' + (display.valueText || tr('Blank', 'Ô trống')) +
          (display.control ? '. ' + tr('Editable in downloaded Excel only.', 'Chỉ chỉnh sửa được trong Excel tải về.') : ''));
        button.setAttribute('aria-pressed', 'false');
        td.append(button);
      }
    }
    $('page-status').textContent = tr('Rows ', 'Dòng ') + start + '–' + stop + ' / ' + sheet.height;
    $('prev').disabled = state.rowPage === 0;
    $('next-page').disabled = stop >= sheet.height;
    inspect(state.address);
  }

  function jumpTo(sheetName, supplied, focus = false) {
    if (!sheets.size) return; // Keep the snapshot-unavailable message and the native download.
    const sheet = sheets.get(sheetName);
    const address = supplied.toUpperCase().trim().replaceAll('$', '');
    if (!sheet || !/^[A-Z]{1,3}[1-9][0-9]{0,6}$/.test(address)) {
      $('jump-warning').textContent = tr('Enter an Excel grid address, for example D23.', 'Nhập địa chỉ ô Excel, ví dụ D23.');
      return;
    }
    const [col, row] = coordinates(address);
    if (col > sheet.width || row > sheet.height) {
      $('jump-warning').textContent = tr('That address is outside the displayed range.', 'Địa chỉ nằm ngoài phạm vi hiển thị.');
      return;
    }
    $('jump-warning').textContent = '';
    state.sheet = sheetName;
    state.address = address;
    state.rowPage = Math.floor((row - 1) / PAGE_SIZE);
    renderBook();
    if (focus) {
      const cell = $('workbook-grid').querySelector('[data-address="' + address + '"]');
      if (cell) { cell.scrollIntoView({ block: 'nearest', inline: 'nearest' }); cell.focus({ preventScroll: true }); }
    }
  }

  $('workbook-grid').addEventListener('click', ({target}) => {
    const cell = target.closest('[data-address]');
    if (cell) { $('jump-warning').textContent = ''; inspect(cell.dataset.address); }
  });
  $('workbook-select').addEventListener('change', () => loadWorkbook($('workbook-select').value));
  function openSavedTrace(event) {
    const link = event.target.closest('a[data-workbook-trace]');
    if (!link || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const params = new URL(link.href).searchParams;
    const book = params.get('workbook');
    const sheet = params.get('sheet');
    const cell = params.get('cell');
    if (!Object.hasOwn(workbooks, book) || !sheet || !cell) return;
    event.preventDefault();
    // Follow the saved formula without resetting live inputs or the manager walkthrough.
    if (state.book !== book) loadWorkbook(book);
    jumpTo(sheet, cell);
    focusInspector();
  }
  $('scenario-trace').addEventListener('click', openSavedTrace);
  $('rq05-evidence').addEventListener('click', openSavedTrace);
  $('sheet-select').addEventListener('change', () => jumpTo($('sheet-select').value, 'A1'));
  function jumpFromReference() {
    if (!sheets.size) return;
    // Accept one Excel A1 reference from the selected workbook, never a range, expression or external file.
    const value = $('cell-address').value.trim();
    const match = /^(?:(?:'((?:[^']|'')+)'|([^!'\[\]=:]+))!\s*)?(\$?[A-Z]{1,3}\$?[1-9][0-9]{0,6})$/i.exec(value);
    if (!match) {
      $('jump-warning').textContent = tr('Enter one cell: D23 or Sheet!D23. Do not paste a range or a formula.', 'Nhập một ô: D23 hoặc Trang!D23. Không dán vùng ô hay công thức.');
      return;
    }
    const [, quoted, unquoted, address] = match;
    const requested = (quoted?.replaceAll("''", "'") ?? unquoted)?.trim();
    const sheet = requested === undefined
      ? state.sheet
      : [...sheets.keys()].find(name => name.toLowerCase() === requested.toLowerCase());
    if (!sheet) {
      $('jump-warning').textContent = tr('That sheet is not in the selected workbook. Choose the correct workbook first.', 'Trang này không có trong tệp Excel đang xem. Hãy chọn đúng tệp trước.');
      return;
    }
    jumpTo(sheet, address, true);
  }

  $('jump').addEventListener('click', jumpFromReference);
  $('cell-address').addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); jumpFromReference(); }
  });
  document.querySelector('.workbook-shortcuts').addEventListener('click', ({target}) => {
    if (target.dataset.cell && target.dataset.book === state.book) jumpTo(...target.dataset.cell.split('!'));
  });
  function page(step) {
    const trigger = $(step > 0 ? 'next-page' : 'prev');
    const heldFocus = document.activeElement === trigger;
    state.rowPage += step;
    const first = state.rowPage * PAGE_SIZE + 1;
    state.address = 'A' + first;
    renderBook();
    document.querySelector('.sheet-scroll').scrollTop = 0;
    if (heldFocus && trigger.disabled) {
      const remaining = $(step > 0 ? 'prev' : 'next-page');
      if (!remaining.disabled) remaining.focus({ preventScroll: true });
    }
  }
  $('prev').addEventListener('click', () => page(-1));
  $('next-page').addEventListener('click', () => page(1));
  function openLocation(focus = false, savedScenario = null) {
    const params = new URLSearchParams(location.search);
    viewedSearch = location.search;
    const citation = params.has('snapshot') ? {
      workbook: params.get('workbook'), sheet: params.get('sheet'), cell: params.get('cell'), snapshot: params.get('snapshot'),
      unique: ['workbook', 'sheet', 'cell', 'snapshot'].every(key => params.getAll(key).length === 1)
    } : null;
    const chosen = citation ? null : params.get('walkthrough');
    const route = Object.hasOwn(walkthroughs, chosen) ? walkthroughs[chosen] : null;
    const previous = activeWalkthrough;
    activeWalkthrough = route ? chosen : null;
    if (savedScenario) applyScenario(savedScenario);
    else if (route) applyPreset(route.preset);
    else if (previous) applyPreset('both');
    else renderScenario();

    const requested = params.getAll('workbook');
    const book = requested.length === 0 ? (route?.book ?? 'original') :
      requested.length === 1 && Object.hasOwn(workbooks, requested[0]) &&
        (!route || route.book === requested[0]) ? requested[0] : null;
    loadWorkbook(book, citation);
    const sheet = route?.sheet ?? params.get('sheet');
    const cell = route?.cell ?? params.get('cell');
    if (sheet && cell) jumpTo(sheet, cell);
    if (focus) focusInspector();
  }

  function focusInspector() {
    $('formula-selection').scrollIntoView({ block: 'center', behavior: 'instant' });
    $('formula-selection').focus({ preventScroll: true });
  }

  $('manager-review').addEventListener('click', event => {
    const link = event.target.closest('a[data-walkthrough]');
    if (!link || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (location.href !== link.href) {
      rememberScenario();
      history.pushState(null, '', link.href);
    }
    openLocation(true);
    rememberScenario();
  });
  window.addEventListener('popstate', ({state: historyState}) => {
    if (viewedSearch !== location.search) openLocation(false, restoreScenario(historyState));
  });
  // A cold Back/Forward can reconstruct the document after opening an evidence file.
  // Restore the same entry's what-if before calculating, but keep reload and new links canonical.
  const returning = window.performance?.getEntriesByType?.('navigation')?.[0]?.type === 'back_forward';
  openLocation(false, returning ? restoreScenario(history.state) : null);
  rememberScenario();
}());
